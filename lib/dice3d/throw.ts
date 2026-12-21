import * as CANNON from "cannon-es";
import { createDieModel, dieMass, type DieModel } from "./polyhedra";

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
  body: CANNON.Body;
  die: DieModel;
}

export interface DiceZone {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

const STABLE_THRESHOLD = 0.12;
const STABLE_FRAMES = 24;
const MAX_STEPS = 60 * 8;

export const DEFAULT_DICE_ZONE: DiceZone = { minX: -11, maxX: 11, minZ: -9, maxZ: 9 };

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

  return {
    world,
    dice: [],
    diceMaterial,
    zone,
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

export function simulateUntilStable(session: DiceWorld) {
  let stableCount = 0;
  for (let step = 0; step < MAX_STEPS; step++) {
    session.world.step(1 / 60);
    const stable = session.dice.every((instance) => isStable(instance.body));
    stableCount = stable ? stableCount + 1 : 0;
    if (stableCount >= STABLE_FRAMES) return;
  }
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
