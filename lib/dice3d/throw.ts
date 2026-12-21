import * as CANNON from "cannon-es";
import { createD20Model, type D20Model } from "./d20";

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
  die: D20Model;
}

export interface DiceWorld {
  world: CANNON.World;
  dice: DieInstance[];
  diceMaterial: CANNON.Material;
  body: CANNON.Body;
  die: D20Model;
}

const STABLE_THRESHOLD = 0.12;
const STABLE_FRAMES = 24;
const MAX_STEPS = 60 * 8;

export function createDiceTable(): DiceWorld {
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
  addWall(-11, 0, Math.PI / 2);
  addWall(11, 0, -Math.PI / 2);
  addWall(0, -9, 0);
  addWall(0, 9, Math.PI);

  return {
    world,
    dice: [],
    diceMaterial,
    body: null as unknown as CANNON.Body,
    die: null as unknown as D20Model,
  };
}

export function createDiceWorld(size: number): DiceWorld {
  const session = createDiceTable();
  addDie(session, size);
  return session;
}

export function addDie(session: DiceWorld, size: number): DieInstance {
  const die = createD20Model(size);
  const body = new CANNON.Body({
    mass: 400,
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

export function createDefaultThrow(): ThrowImpulse {
  return {
    position: {
      x: -9.2,
      y: 2.4,
      z: -6 + (Math.random() - 0.5) * 2.2,
    },
    quaternion: {
      x: Math.random(),
      y: Math.random(),
      z: Math.random(),
      w: Math.random() + 0.4,
    },
    velocity: {
      x: 30 + Math.random() * 6,
      y: 38 + Math.random() * 6,
      z: 10 + Math.random() * 4,
    },
    angularVelocity: {
      x: 30 * Math.random() - 10,
      y: 30 * Math.random() - 10,
      z: 30 * Math.random() - 10,
    },
  };
}

export function applyThrow(session: DiceWorld, impulse: ThrowImpulse) {
  const { body } = session;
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
