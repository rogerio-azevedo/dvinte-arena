import * as CANNON from "cannon-es";
import { Quaternion, Vector3 } from "three";
import { createDieModel, dieMass, getUpsideValue, shiftUpperValue, type DieModel } from "./polyhedra";

export interface Vec3Like {
  x: number;
  y: number;
  z: number;
}

export interface QuatLike extends Vec3Like {
  w: number;
}

export interface ThrowImpulse {
  position: Vec3Like;
  quaternion: QuatLike;
  velocity: Vec3Like;
  angularVelocity: Vec3Like;
}

export interface BodySnapshot {
  position: Vec3Like;
  quaternion: QuatLike;
  velocity: Vec3Like;
  angularVelocity: Vec3Like;
}

export interface DieInstance {
  body: CANNON.Body;
  die: DieModel;
}

export interface DiceWorld {
  world: CANNON.World;
  dice: DieInstance[];
  diceMaterial: CANNON.Material;
  zone: DiceZone;
  floorY: number;
  body: CANNON.Body;
  die: DieModel;
}

export interface DiceZone {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface BoardObstacle {
  x: number;
  z: number;
  radius: number;
  height: number;
  kind: "wall" | "mini";
}

export interface BoardThrowOptions {
  zone: DiceZone;
  index: number;
  count: number;
  obstacles?: BoardObstacle[];
  focus?: { x: number; z: number };
  yaw?: number;
  dieRadius?: number;
  floorY?: number;
  attempt?: number;
  rng?: () => number;
}

export interface PlannedDieSpec {
  sides: number;
  value: number;
}

const STABLE_THRESHOLD = 0.12;
const STABLE_FRAMES = 24;
const MAX_STEPS = 60 * 8;
const MAX_PLAN_ATTEMPTS = 10;

export const BOARD_DICE_FLOOR_Y = 0.02;
export const BOARD_DICE_GRAVITY = -9.82 * 9;
export const DICE_FIXED_DT = 1 / 60;
export const DICE_MAX_STEPS = MAX_STEPS;

export const DEFAULT_DICE_ZONE: DiceZone = { minX: -11, maxX: 11, minZ: -9, maxZ: 9 };

export function boardDiceZone(width: number, height: number, inset = 0.2): DiceZone {
  const halfW = Math.max(1.2, width / 2 - inset);
  const halfH = Math.max(1.2, height / 2 - inset);
  return {
    minX: -halfW,
    maxX: halfW,
    minZ: -halfH,
    maxZ: halfH,
  };
}

export function boardDieSize(width: number, height: number): number {
  return Math.max(0.55, Math.min(0.8, Math.min(width, height) / 14));
}

function addPerimeterWalls(world: CANNON.World, zone: DiceZone, barrierMaterial: CANNON.Material) {
  const addWall = (x: number, z: number, yaw: number) => {
    const wall = new CANNON.Body({ mass: 0, material: barrierMaterial });
    wall.addShape(new CANNON.Plane());
    wall.position.set(x, 0, z);
    wall.quaternion.setFromEuler(0, yaw, 0);
    world.addBody(wall);
  };
  addWall(zone.minX, 0, Math.PI / 2);
  addWall(zone.maxX, 0, -Math.PI / 2);
  addWall(0, zone.minZ, 0);
  addWall(0, zone.maxZ, Math.PI);
}

function addBoardObstacles(
  world: CANNON.World,
  obstacles: BoardObstacle[],
  floorY: number,
  barrierMaterial: CANNON.Material,
) {
  for (const obs of obstacles) {
    const body = new CANNON.Body({ mass: 0, material: barrierMaterial });
    body.position.set(obs.x, floorY, obs.z);
    if (obs.kind === "wall") {
      const boxH = Math.max(0.36, obs.height * 0.62);
      body.addShape(
        new CANNON.Box(new CANNON.Vec3(obs.radius, boxH / 2, obs.radius)),
        new CANNON.Vec3(0, boxH / 2, 0),
      );
      // Domed cap prevents dice from balancing cocked on top of walls/crates/rocks.
      body.addShape(
        new CANNON.Sphere(obs.radius * 1.08),
        new CANNON.Vec3(0, obs.height * 0.56, 0),
      );
    } else {
      const r = obs.radius + 0.04;
      body.addShape(new CANNON.Sphere(r), new CANNON.Vec3(0, r * 0.78, 0));
      if (obs.height > r * 1.35) {
        body.addShape(
          new CANNON.Sphere(r * 0.88),
          new CANNON.Vec3(0, Math.max(r, obs.height - r * 0.45), 0),
        );
      }
    }
    world.addBody(body);
  }
}

export function createDiceTable(zone: DiceZone = DEFAULT_DICE_ZONE): DiceWorld {
  const world = new CANNON.World({ gravity: new CANNON.Vec3(0, -9.82 * 20, 0) });
  world.broadphase = new CANNON.NaiveBroadphase();
  (world.solver as CANNON.GSSolver).iterations = 16;

  const diceMaterial = new CANNON.Material("dice");
  const floorMaterial = new CANNON.Material("floor");
  const barrierMaterial = new CANNON.Material("barrier");
  world.addContactMaterial(
    new CANNON.ContactMaterial(floorMaterial, diceMaterial, { friction: 0.01, restitution: 0.5 }),
  );
  world.addContactMaterial(
    new CANNON.ContactMaterial(barrierMaterial, diceMaterial, { friction: 0, restitution: 1 }),
  );
  world.addContactMaterial(
    new CANNON.ContactMaterial(diceMaterial, diceMaterial, { friction: 0, restitution: 0.5 }),
  );

  const floorBody = new CANNON.Body({ mass: 0, material: floorMaterial });
  floorBody.addShape(new CANNON.Plane());
  floorBody.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
  world.addBody(floorBody);

  addPerimeterWalls(world, zone, barrierMaterial);

  return {
    world,
    dice: [],
    diceMaterial,
    zone,
    floorY: 0,
    body: null as unknown as CANNON.Body,
    die: null as unknown as DieModel,
  };
}

export function createBoardDiceTable(
  zone: DiceZone,
  obstacles: BoardObstacle[] = [],
  floorY = BOARD_DICE_FLOOR_Y,
): DiceWorld {
  const world = new CANNON.World({ gravity: new CANNON.Vec3(0, BOARD_DICE_GRAVITY, 0) });
  world.broadphase = new CANNON.NaiveBroadphase();
  (world.solver as CANNON.GSSolver).iterations = 16;

  const diceMaterial = new CANNON.Material("dice");
  const floorMaterial = new CANNON.Material("floor");
  const barrierMaterial = new CANNON.Material("barrier");
  world.addContactMaterial(
    new CANNON.ContactMaterial(floorMaterial, diceMaterial, { friction: 0.1, restitution: 0.42 }),
  );
  world.addContactMaterial(
    new CANNON.ContactMaterial(barrierMaterial, diceMaterial, { friction: 0.02, restitution: 0.62 }),
  );
  world.addContactMaterial(
    new CANNON.ContactMaterial(diceMaterial, diceMaterial, { friction: 0.04, restitution: 0.45 }),
  );

  const floorBody = new CANNON.Body({ mass: 0, material: floorMaterial });
  floorBody.addShape(new CANNON.Plane());
  floorBody.position.set(0, floorY, 0);
  floorBody.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
  world.addBody(floorBody);

  addPerimeterWalls(world, zone, barrierMaterial);
  addBoardObstacles(world, obstacles, floorY, barrierMaterial);

  return {
    world,
    dice: [],
    diceMaterial,
    zone,
    floorY,
    body: null as unknown as CANNON.Body,
    die: null as unknown as DieModel,
  };
}

export function createDiceWorld(size: number, sides = 20): DiceWorld {
  const session = createDiceTable();
  addDie(session, sides, size);
  return session;
}

export function addDie(session: DiceWorld, sides: number, size: number): DieInstance {
  const die = createDieModel(sides, size);
  const body = new CANNON.Body({
    mass: dieMass(sides),
    material: session.diceMaterial,
    shape: new CANNON.ConvexPolyhedron({
      vertices: die.cannonVertices.map((vertex) => new CANNON.Vec3(vertex.x, vertex.y, vertex.z)),
      faces: die.cannonFaces,
    }),
  });
  body.linearDamping = 0.1;
  body.angularDamping = 0.1;
  session.world.addBody(body);
  const instance = { body, die };
  session.dice.push(instance);
  session.body = body;
  session.die = die;
  return instance;
}

export function createThrow(zone: DiceZone, index: number, count: number): ThrowImpulse {
  const width = zone.maxX - zone.minX;
  const depth = zone.maxZ - zone.minZ;
  const spread = count <= 1 ? 0 : (index / (count - 1) - 0.5) * Math.min(width, depth) * 0.35;
  const fromLeft = index % 2 === 0;
  const startX = fromLeft ? zone.minX + width * 0.12 : zone.maxX - width * 0.12;
  const startZ = (zone.minZ + zone.maxZ) / 2 + spread;
  const dirX = fromLeft ? 1 : -1;
  return {
    position: {
      x: startX,
      y: 2.4,
      z: startZ + (Math.random() - 0.5) * 0.6,
    },
    quaternion: {
      x: Math.random(),
      y: Math.random(),
      z: Math.random(),
      w: Math.random() + 0.4,
    },
    velocity: {
      x: dirX * (14 + Math.random() * 6 + width * 0.55),
      y: 38 + Math.random() * 6,
      z: (Math.random() - 0.5) * Math.max(8, depth * 0.35),
    },
    angularVelocity: {
      x: 30 * Math.random() - 10,
      y: 30 * Math.random() - 10,
      z: 30 * Math.random() - 10,
    },
  };
}

function clampNumber(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function dieCircumradius(die: DieModel): number {
  let maxLen = die.size;
  for (const v of die.cannonVertices) {
    const len = Math.hypot(v.x, v.y, v.z);
    if (len > maxLen) maxLen = len;
  }
  return maxLen;
}

function minClearanceToObstacles(x: number, z: number, obstacles: BoardObstacle[]): number {
  let best = Infinity;
  for (const obs of obstacles) {
    const dist = Math.hypot(x - obs.x, z - obs.z) - obs.radius;
    if (dist < best) best = dist;
  }
  return best;
}

function findOpenTarget(
  zone: DiceZone,
  focus: { x: number; z: number },
  obstacles: BoardObstacle[],
  dieRadius: number,
  attempt: number,
): { x: number; z: number } {
  const margin = Math.min(
    dieRadius * 1.25,
    Math.max(0.35, Math.min(zone.maxX - zone.minX, zone.maxZ - zone.minZ) * 0.28),
  );
  const minX = zone.minX + margin;
  const maxX = zone.maxX - margin;
  const minZ = zone.minZ + margin;
  const maxZ = zone.maxZ - margin;
  const fx = clampNumber(focus.x, minX, maxX);
  const fz = clampNumber(focus.z, minZ, maxZ);

  const desiredClearance = dieRadius * 1.2;
  const shiftAngle = attempt * 1.15;
  const shiftDist = attempt === 0 ? 0 : Math.min(2.8, 0.75 * attempt);
  const preferredX = clampNumber(fx + Math.cos(shiftAngle) * shiftDist, minX, maxX);
  const preferredZ = clampNumber(fz + Math.sin(shiftAngle) * shiftDist, minZ, maxZ);

  if (minClearanceToObstacles(preferredX, preferredZ, obstacles) >= desiredClearance) {
    return { x: preferredX, z: preferredZ };
  }

  let best = { x: preferredX, z: preferredZ };
  let bestScore = -Infinity;
  const step = 0.75;
  for (let x = minX; x <= maxX + 1e-6; x += step) {
    for (let z = minZ; z <= maxZ + 1e-6; z += step) {
      const cx = Math.min(x, maxX);
      const cz = Math.min(z, maxZ);
      const clearance = Math.min(minClearanceToObstacles(cx, cz, obstacles), dieRadius * 2.4);
      const distToPreferred = Math.hypot(cx - preferredX, cz - preferredZ);
      const score = clearance * 3.2 - distToPreferred * 0.35;
      if (score > bestScore) {
        bestScore = score;
        best = { x: cx, z: cz };
      }
    }
  }
  return best;
}

export function createBoardThrow({
  zone,
  index,
  count,
  obstacles = [],
  focus = { x: 0, z: 0 },
  yaw = 0,
  dieRadius = 0.78,
  floorY = BOARD_DICE_FLOOR_Y,
  attempt = 0,
  rng = Math.random,
}: BoardThrowOptions): ThrowImpulse {
  const width = zone.maxX - zone.minX;
  const depth = zone.maxZ - zone.minZ;
  const margin = Math.min(dieRadius * 1.15, Math.max(0.35, Math.min(width, depth) * 0.25));
  const minX = zone.minX + margin;
  const maxX = zone.maxX - margin;
  const minZ = zone.minZ + margin;
  const maxZ = zone.maxZ - margin;

  const target = findOpenTarget(zone, focus, obstacles, dieRadius, attempt);

  // Camera right vector on XZ plane so throws feel natural from any orbit yaw.
  const baseAngle = yaw + attempt * 0.85;
  const sideSign = index % 2 === 0 ? -1 : 1;
  const dirX = Math.cos(baseAngle) * sideSign;
  const dirZ = -Math.sin(baseAngle) * sideSign;
  const perpX = -dirZ;
  const perpZ = dirX;

  const maxSpan = Math.min(width, depth);
  const launchDist = clampNumber(maxSpan * 0.42, 2.2, 5.4);
  const spreadStep = Math.max(dieRadius * 2.1, 1.35);
  const spread = count <= 1 ? 0 : (index - (count - 1) / 2) * spreadStep;

  let startX = clampNumber(target.x - dirX * launchDist + perpX * spread, minX, maxX);
  let startZ = clampNumber(target.z - dirZ * launchDist + perpZ * spread, minZ, maxZ);

  // If launch ended up too close to target (near board edge), throw from the opposite side instead.
  if (Math.hypot(target.x - startX, target.z - startZ) < 1.8) {
    startX = clampNumber(target.x + dirX * launchDist + perpX * spread, minX, maxX);
    startZ = clampNumber(target.z + dirZ * launchDist + perpZ * spread, minZ, maxZ);
  }

  let dx = target.x - startX;
  let dz = target.z - startZ;
  const dist = Math.hypot(dx, dz);
  if (dist > 0.05) {
    dx /= dist;
    dz /= dist;
  } else {
    dx = dirX;
    dz = dirZ;
  }

  const speed = clampNumber(dist * 1.15 + rng() * 1.8, 5.0, 12.2);
  const lateralJitter = (rng() - 0.5) * 1.6;
  const spin = () => (rng() < 0.5 ? -1 : 1) * (11 + rng() * 11);

  return {
    position: {
      x: startX,
      y: floorY + Math.max(1.5, dieRadius * 2.05) + index * 0.25,
      z: startZ,
    },
    quaternion: {
      x: rng() * 2 - 1,
      y: rng() * 2 - 1,
      z: rng() * 2 - 1,
      w: rng() + 0.4,
    },
    velocity: {
      x: dx * speed - dz * lateralJitter,
      y: 12.5 + rng() * 3.0,
      z: dz * speed + dx * lateralJitter,
    },
    angularVelocity: {
      x: spin(),
      y: spin(),
      z: spin(),
    },
  };
}

export function createDefaultThrow(): ThrowImpulse {
  return createThrow(DEFAULT_DICE_ZONE, 0, 1);
}

export function applyThrow(session: DiceWorld, impulse: ThrowImpulse, instance = session.dice[session.dice.length - 1]) {
  const body = instance?.body ?? session.body;
  body.position.set(impulse.position.x, impulse.position.y, impulse.position.z);
  body.quaternion.set(
    impulse.quaternion.x,
    impulse.quaternion.y,
    impulse.quaternion.z,
    impulse.quaternion.w,
  );
  body.quaternion.normalize();
  body.velocity.set(impulse.velocity.x, impulse.velocity.y, impulse.velocity.z);
  body.angularVelocity.set(
    impulse.angularVelocity.x,
    impulse.angularVelocity.y,
    impulse.angularVelocity.z,
  );
  body.force.set(0, 0, 0);
  body.torque.set(0, 0, 0);
  body.previousPosition.copy(body.position);
  body.interpolatedPosition.copy(body.position);
  body.previousQuaternion.copy(body.quaternion);
  body.interpolatedQuaternion.copy(body.quaternion);
}

export function freezeBody(body: CANNON.Body) {
  body.type = CANNON.Body.STATIC;
  body.mass = 0;
  body.velocity.set(0, 0, 0);
  body.angularVelocity.set(0, 0, 0);
  body.force.set(0, 0, 0);
  body.torque.set(0, 0, 0);
  body.updateMassProperties();
  body.previousPosition.copy(body.position);
  body.interpolatedPosition.copy(body.position);
  body.previousQuaternion.copy(body.quaternion);
  body.interpolatedQuaternion.copy(body.quaternion);
}

export function snapshotBody(body: CANNON.Body): BodySnapshot {
  return {
    position: { x: body.position.x, y: body.position.y, z: body.position.z },
    quaternion: {
      x: body.quaternion.x,
      y: body.quaternion.y,
      z: body.quaternion.z,
      w: body.quaternion.w,
    },
    velocity: { x: body.velocity.x, y: body.velocity.y, z: body.velocity.z },
    angularVelocity: {
      x: body.angularVelocity.x,
      y: body.angularVelocity.y,
      z: body.angularVelocity.z,
    },
  };
}

export function restoreBody(body: CANNON.Body, snapshot: BodySnapshot) {
  body.position.set(snapshot.position.x, snapshot.position.y, snapshot.position.z);
  body.quaternion.set(
    snapshot.quaternion.x,
    snapshot.quaternion.y,
    snapshot.quaternion.z,
    snapshot.quaternion.w,
  );
  body.velocity.set(snapshot.velocity.x, snapshot.velocity.y, snapshot.velocity.z);
  body.angularVelocity.set(
    snapshot.angularVelocity.x,
    snapshot.angularVelocity.y,
    snapshot.angularVelocity.z,
  );
  body.force.set(0, 0, 0);
  body.torque.set(0, 0, 0);
  body.previousPosition.copy(body.position);
  body.interpolatedPosition.copy(body.position);
  body.previousQuaternion.copy(body.quaternion);
  body.interpolatedQuaternion.copy(body.quaternion);
}

function isStable(body: CANNON.Body) {
  return (
    Math.abs(body.velocity.x) < STABLE_THRESHOLD &&
    Math.abs(body.velocity.y) < STABLE_THRESHOLD &&
    Math.abs(body.velocity.z) < STABLE_THRESHOLD &&
    Math.abs(body.angularVelocity.x) < STABLE_THRESHOLD &&
    Math.abs(body.angularVelocity.y) < STABLE_THRESHOLD &&
    Math.abs(body.angularVelocity.z) < STABLE_THRESHOLD
  );
}

export function simulateUntilStable(session: DiceWorld): number {
  let stableCount = 0;
  for (let step = 0; step < MAX_STEPS; step++) {
    session.world.step(DICE_FIXED_DT);
    const stable = session.dice.every((instance) => isStable(instance.body));
    stableCount = stable ? stableCount + 1 : 0;
    if (stableCount >= STABLE_FRAMES) return step + 1;
  }
  return MAX_STEPS;
}

const FLOOR_NORMAL = new Vector3(0, -1, 0);
const FLAT_FACE_ALIGNMENT = Math.cos(Math.PI / 18); // within 10 degrees of a numbered supporting face

function bodyRotation(instance: DieInstance): Quaternion {
  const q = instance.body.quaternion;
  return new Quaternion(q.x, q.y, q.z, q.w).normalize();
}

function bottomY(die: DieModel, rotation: Quaternion): number {
  return Math.min(...die.cannonVertices.map((v) => v.clone().applyQuaternion(rotation).y));
}

/** A sleeping body can still be leaning against a low obstacle or resting on an edge. */
export function isDieFlatOnFloor(instance: DieInstance, floorY: number): boolean {
  const rotation = bodyRotation(instance);
  const flat = instance.die.faces.some((face) =>
    face.materialIndex !== 0 &&
    face.normal.clone().applyQuaternion(rotation).dot(FLOOR_NORMAL) >= FLAT_FACE_ALIGNMENT,
  );
  return flat && Math.abs(instance.body.position.y + bottomY(instance.die, rotation) - floorY)
    <= Math.max(0.07, instance.die.size * 0.12);
}

/**
 * Visual-only final pose. Keep the labels already painted for the authoritative
 * result; choose the nearest supporting face that actually displays that number.
 * No RNG, input mutation or game-result callback here.
 */
export function accommodateBoardDie(
  session: DiceWorld,
  instance: DieInstance,
  value: number,
  obstacles: readonly BoardObstacle[],
): boolean {
  const current = bodyRotation(instance);
  let best: Quaternion | undefined;
  let smallestRotation = Infinity;
  for (const face of instance.die.faces) {
    if (face.materialIndex === 0) continue;
    const worldNormal = face.normal.clone().applyQuaternion(current).normalize();
    const rotation = new Quaternion().setFromUnitVectors(worldNormal, FLOOR_NORMAL).multiply(current).normalize();
    if (getUpsideValue(instance.die, rotation) !== value) continue;
    const angle = current.angleTo(rotation);
    if (angle < smallestRotation) {
      best = rotation;
      smallestRotation = angle;
    }
  }
  if (!best) return false;

  // Conservative circumradii for surrounding bodies/geometry. Never move or
  // disable obstacles or previously displayed dice to force a readable result.
  const radius = dieCircumradius(instance.die);
  const padding = 0.025;
  const blocked = (x: number, z: number) => obstacles.some((obs) => {
    const obstacleRadius = obs.kind === "wall" ? obs.radius * Math.SQRT2 : obs.radius + 0.04;
    return Math.hypot(x - obs.x, z - obs.z) < radius + obstacleRadius + padding;
  }) || session.dice.some((other) =>
    other !== instance && other.body.collisionFilterMask !== 0 &&
    Math.hypot(x - other.body.position.x, z - other.body.position.z)
      < radius + dieCircumradius(other.die) + padding,
  );
  const minX = session.zone.minX + radius + padding, maxX = session.zone.maxX - radius - padding;
  const minZ = session.zone.minZ + radius + padding, maxZ = session.zone.maxZ - radius - padding;
  if (minX > maxX || minZ > maxZ) return false;
  const ox = clampNumber(instance.body.position.x, minX, maxX);
  const oz = clampNumber(instance.body.position.z, minZ, maxZ);
  let target: { x: number; z: number } | undefined;
  if (!blocked(ox, oz)) target = { x: ox, z: oz };
  else {
    let distance = Infinity;
    const step = Math.max(0.18, radius * 0.35);
    for (let x = minX; x <= maxX + step; x += step) {
      for (let z = minZ; z <= maxZ + step; z += step) {
        const cx = Math.min(x, maxX), cz = Math.min(z, maxZ);
        const d = Math.hypot(cx - ox, cz - oz);
        if (d < distance && !blocked(cx, cz)) {
          distance = d;
          target = { x: cx, z: cz };
        }
      }
    }
  }
  if (!target) return false;
  restoreBody(instance.body, {
    position: { ...target, y: session.floorY - bottomY(instance.die, best) + 0.003 },
    quaternion: { x: best.x, y: best.y, z: best.z, w: best.w },
    velocity: { x: 0, y: 0, z: 0 },
    angularVelocity: { x: 0, y: 0, z: 0 },
  });
  instance.body.aabbNeedsUpdate = true;
  return true;
}

export function displaysBoardDieResult(instance: DieInstance, value: number): boolean {
  return getUpsideValue(instance.die, bodyRotation(instance)) === value;
}

export function isRestingOnBoard(
  instance: DieInstance,
  zone: DiceZone,
  floorY: number,
  obstacles: BoardObstacle[] = [],
): boolean {
  const { body, die } = instance;
  if (!isStable(body) || !isDieFlatOnFloor(instance, floorY)) return false;
  const radius = dieCircumradius(die);
  if (
    body.position.x < zone.minX - 0.05 ||
    body.position.x > zone.maxX + 0.05 ||
    body.position.z < zone.minZ - 0.05 ||
    body.position.z > zone.maxZ + 0.05
  ) {
    return false;
  }
  // Resting flat on the floor keeps center height below one circumradius above floorY.
  if (body.position.y < floorY - 0.1 || body.position.y > floorY + radius * 1.08) {
    return false;
  }
  for (const obs of obstacles) {
    const dist = Math.hypot(body.position.x - obs.x, body.position.z - obs.z);
    if (dist < obs.radius + radius * 0.35) return false;
  }
  return true;
}

export function planBoardDice(
  session: DiceWorld,
  specs: PlannedDieSpec[],
  size: number,
  options: {
    obstacles?: BoardObstacle[];
    focus?: { x: number; z: number };
    yaw?: number;
    rng?: () => number;
  } = {},
): {
  added: DieInstance[];
  restingSnapshots: BodySnapshot[];
  steps: number;
  clean: boolean;
} {
  const obstacles = options.obstacles ?? [];
  const existingObstacles: BoardObstacle[] = session.dice.map((instance) => ({
    x: instance.body.position.x,
    z: instance.body.position.z,
    radius: dieCircumradius(instance.die),
    height: dieCircumradius(instance.die) * 2,
    kind: "mini",
  }));
  const allObstacles = [...obstacles, ...existingObstacles];

  const added = specs.map((spec) => addDie(session, spec.sides, size));
  let chosenStart: BodySnapshot[] = [];
  let chosenResting: BodySnapshot[] = [];
  let chosenSteps = MAX_STEPS;
  let chosenClean = false;

  for (let attempt = 0; attempt < MAX_PLAN_ATTEMPTS; attempt++) {
    added.forEach((instance, index) => {
      const impulse = createBoardThrow({
        zone: session.zone,
        index,
        count: added.length,
        obstacles: allObstacles,
        focus: options.focus,
        yaw: options.yaw,
        dieRadius: dieCircumradius(instance.die),
        floorY: session.floorY,
        attempt,
        rng: options.rng,
      });
      applyThrow(session, impulse, instance);
    });

    const startSnapshots = added.map((instance) => snapshotBody(instance.body));
    const steps = simulateUntilStable(session);
    const restingSnapshots = added.map((instance) => snapshotBody(instance.body));
    const clean = added.every((instance) =>
      isRestingOnBoard(instance, session.zone, session.floorY, allObstacles),
    );

    const better =
      chosenStart.length === 0 ||
      (clean && !chosenClean) ||
      (clean === chosenClean && steps < chosenSteps);
    if (better) {
      chosenStart = startSnapshots;
      chosenResting = restingSnapshots;
      chosenSteps = steps;
      chosenClean = clean;
    }
    if (chosenClean && chosenSteps <= 150) break;
    if (chosenClean && attempt >= 4) break;
  }

  // Remap die faces based on the ACTUAL multi-die resting quaternions, then rewind to throw start.
  added.forEach((instance, index) => {
    const resting = chosenResting[index]!;
    shiftUpperValue(
      instance.die,
      new Quaternion(
        resting.quaternion.x,
        resting.quaternion.y,
        resting.quaternion.z,
        resting.quaternion.w,
      ),
      specs[index]!.value,
    );
    restoreBody(instance.body, chosenStart[index]!);
  });

  return {
    added,
    restingSnapshots: chosenResting,
    steps: chosenSteps,
    clean: chosenClean,
  };
}

export function snapshotWorld(session: DiceWorld): BodySnapshot[] {
  return session.dice.map((instance) => snapshotBody(instance.body));
}

export function restoreWorld(session: DiceWorld, snapshots: BodySnapshot[]) {
  session.dice.forEach((instance, index) => {
    const snapshot = snapshots[index];
    if (snapshot) restoreBody(instance.body, snapshot);
  });
}

export function isBodyStable(body: CANNON.Body) {
  return isStable(body);
}

export const DICE_STABLE_FRAMES = STABLE_FRAMES;
