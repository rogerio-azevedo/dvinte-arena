import { readFileSync } from "node:fs";
import * as T from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

const RIG = "public/minis/KayKit_Character_Animations_1.1/Animations/gltf/Rig_Large";
const FILES = ["General", "MovementBasic", "MovementAdvanced", "CombatMelee"];

/** Clipe do dragão e o clipe KayKit de onde vêm tempo e pose. */
export const CLIP_SOURCES: { name: string; source: string; shorten?: number }[] = [
  { name: "Idle_A", source: "Idle_A" },
  { name: "Idle_B", source: "Idle_B" },
  { name: "Walking_A", source: "Walking_A" },
  { name: "Running_A", source: "Running_A" },
  { name: "Hit_A", source: "Hit_A" },
  { name: "Death_A", source: "Death_A" },
  { name: "Dodge_Backward", source: "Dodge_Backwards" },
  { name: "Dragon_Bite", source: "Melee_1H_Stab" },
  { name: "Dragon_Claw", source: "Melee_1H_Slash" },
  { name: "Dragon_Tail_Slap", source: "Melee_2H_Attack" },
  { name: "Dragon_Breath", source: "Melee_2H_Slam", shorten: 1.65 },
];

const BONE_MAP: Record<string, string> = {
  hips: "hips",
  spine: "spine",
  chest: "chest",
  head: "head",
  upperlegl: "hindUpperL",
  lowerlegl: "hindLowerL",
  footl: "hindPawL",
  upperlegr: "hindUpperR",
  lowerlegr: "hindLowerR",
  footr: "hindPawR",
  upperarml: "foreUpperL",
  lowerarml: "foreLowerL",
  handl: "forePawL",
  upperarmr: "foreUpperR",
  lowerarmr: "foreLowerR",
  handr: "forePawR",
};

const LEGS: { upper: string; lower: string; paw: string; sourceFoot: string; pole: T.Vector3 }[] = [
  { upper: "hindUpperL", lower: "hindLowerL", paw: "hindPawL", sourceFoot: "footl", pole: new T.Vector3(0.2, 0, -1) },
  { upper: "hindUpperR", lower: "hindLowerR", paw: "hindPawR", sourceFoot: "footr", pole: new T.Vector3(-0.2, 0, -1) },
  { upper: "foreUpperL", lower: "foreLowerL", paw: "forePawL", sourceFoot: "handl", pole: new T.Vector3(0.15, 0, 1) },
  { upper: "foreUpperR", lower: "foreLowerR", paw: "forePawR", sourceFoot: "handr", pole: new T.Vector3(-0.15, 0, 1) },
];

const SCALE = 0.34;
const FPS = 24;

async function loadLibrary() {
  const loader = new GLTFLoader();
  const clips = new Map<string, T.AnimationClip>();
  let scene: T.Object3D | null = null;
  for (const file of FILES) {
    const bytes = readFileSync(`${RIG}/Rig_Large_${file}.glb`);
    const gltf = await loader.parseAsync(new Uint8Array(bytes).buffer, "");
    scene ??= gltf.scene;
    for (const clip of gltf.animations) clips.set(clip.name, clip);
  }
  if (!scene) throw new Error("Rig_Large ausente.");
  return { scene, clips };
}

function skinnedMinY(root: T.Object3D) {
  root.updateMatrixWorld(true);
  let minY = Infinity;
  const v = new T.Vector3();
  root.traverse((obj) => {
    const mesh = obj as T.SkinnedMesh;
    if (!mesh.isSkinnedMesh) return;
    mesh.skeleton.update();
    const pos = mesh.geometry.getAttribute("position");
    for (let i = 0; i < pos.count; i++) {
      mesh.getVertexPosition(i, v);
      mesh.localToWorld(v);
      if (v.y < minY) minY = v.y;
    }
  });
  return minY;
}

function worldPos(root: T.Object3D, name: string) {
  const node = root.getObjectByName(name);
  if (!node) throw new Error(`Nó ausente: ${name}`);
  const p = new T.Vector3();
  node.getWorldPosition(p);
  return p;
}

function worldQuat(root: T.Object3D, name: string) {
  const node = root.getObjectByName(name);
  if (!node) throw new Error(`Nó ausente: ${name}`);
  const q = new T.Quaternion();
  node.getWorldQuaternion(q);
  return q;
}

function setWorldQuat(bone: T.Object3D, world: T.Quaternion) {
  const parent = new T.Quaternion();
  bone.parent!.getWorldQuaternion(parent);
  bone.quaternion.copy(parent.invert().multiply(world));
  bone.updateMatrixWorld(true);
}

/** IK de dois ossos: leva a pata até o alvo, com o joelho apontando para o polo. */
function solveLeg(root: T.Object3D, upperName: string, lowerName: string, pawName: string, target: T.Vector3, pole: T.Vector3) {
  const upper = root.getObjectByName(upperName)!;
  const lower = root.getObjectByName(lowerName)!;
  const paw = root.getObjectByName(pawName)!;
  root.updateMatrixWorld(true);
  const hip = worldPos(root, upperName);
  const knee = worldPos(root, lowerName);
  const foot = worldPos(root, pawName);
  const lenA = hip.distanceTo(knee);
  const lenB = knee.distanceTo(foot);
  const toTarget = target.clone().sub(hip);
  const dist = T.MathUtils.clamp(toTarget.length(), 0.02, lenA + lenB - 0.002);
  const dir = toTarget.normalize();
  const cosHip = T.MathUtils.clamp((lenA * lenA + dist * dist - lenB * lenB) / (2 * lenA * dist), -1, 1);
  const hipAngle = Math.acos(cosHip);
  const poleDir = pole.clone().addScaledVector(dir, -pole.dot(dir));
  if (poleDir.lengthSq() < 1e-6) poleDir.set(0, 0, 1);
  poleDir.normalize();
  const kneeTarget = hip.clone().addScaledVector(dir, Math.cos(hipAngle) * lenA).addScaledVector(poleDir, Math.sin(hipAngle) * lenA);

  const aim = (bone: T.Object3D, child: T.Object3D, goal: T.Vector3) => {
    const from = worldPos(root, bone.name);
    const current = worldPos(root, child.name).sub(from).normalize();
    const desired = goal.clone().sub(from).normalize();
    const rot = new T.Quaternion().setFromUnitVectors(current, desired);
    const world = worldQuat(root, bone.name);
    setWorldQuat(bone, rot.multiply(world));
  };
  aim(upper, lower, kneeTarget);
  aim(lower, paw, target);
}

function pulse(t: number, a: number, b: number, c: number) {
  if (t <= a || t >= c) return 0;
  if (t < b) return T.MathUtils.smoothstep(t, a, b);
  return 1 - T.MathUtils.smoothstep(t, b, c);
}

interface Rest {
  quat: Map<string, T.Quaternion>;
  pos: Map<string, T.Vector3>;
  localPos: Map<string, T.Vector3>;
  localQuat: Map<string, T.Quaternion>;
}

function capture(root: T.Object3D, names: string[]): Rest {
  root.updateMatrixWorld(true);
  const rest: Rest = { quat: new Map(), pos: new Map(), localPos: new Map(), localQuat: new Map() };
  for (const name of names) {
    const node = root.getObjectByName(name);
    if (!node) continue;
    rest.quat.set(name, worldQuat(root, name));
    rest.pos.set(name, worldPos(root, name));
    rest.localPos.set(name, node.position.clone());
    rest.localQuat.set(name, node.quaternion.clone());
  }
  return rest;
}

function resetPose(root: T.Object3D, rest: Rest) {
  for (const [name, q] of rest.localQuat) {
    const node = root.getObjectByName(name)!;
    node.quaternion.copy(q);
    node.position.copy(rest.localPos.get(name)!);
  }
  root.updateMatrixWorld(true);
}

export async function createOpusClips(dragon: T.Object3D): Promise<T.AnimationClip[]> {
  const { scene: source, clips } = await loadLibrary();
  const sourceNames = ["hips", "spine", "chest", "head", ...Object.keys(BONE_MAP)];
  const dragonNames = [
    "hips",
    "spine",
    "chest",
    "neck",
    "head",
    "jaw",
    "wingL",
    "wingTipL",
    "wingR",
    "wingTipR",
    "tail1",
    "tail2",
    "tail3",
    "tail4",
    "tail5",
    ...LEGS.flatMap((l) => [l.upper, l.lower, l.paw]),
  ];
  const sourceRest = capture(source, [...new Set(sourceNames)]);
  const dragonRest = capture(dragon, dragonNames);
  const mixer = new T.AnimationMixer(source);
  const out: T.AnimationClip[] = [];

  for (const spec of CLIP_SOURCES) {
    const sourceClip = clips.get(spec.source);
    if (!sourceClip) throw new Error(`Clipe KayKit ausente: ${spec.source}`);
    const duration = spec.shorten ?? sourceClip.duration;
    const frames = Math.max(2, Math.round(duration * FPS));
    const times: number[] = [];
    const pose: Record<string, { q: number[]; p: number[] }> = {};
    for (const name of dragonNames) pose[name] = { q: [], p: [] };

    const action = mixer.clipAction(sourceClip);
    action.reset().play();
    action.setLoop(T.LoopOnce, 1);
    action.clampWhenFinished = true;

    const planted = spec.name === "Idle_A" || spec.name === "Walking_A" || spec.name === "Idle_B";
    const restFeet = new Map(LEGS.map((leg) => [leg.paw, dragonRest.pos.get(leg.paw)!.clone()]));
    const sourceFootRest = new Map(LEGS.map((leg) => [leg.sourceFoot, sourceRest.pos.get(leg.sourceFoot)!.clone()]));

    for (let i = 0; i <= frames; i++) {
      const t = i / frames;
      const time = Math.min(sourceClip.duration, t * sourceClip.duration);
      times.push(t * duration);
      mixer.setTime(time);
      source.updateMatrixWorld(true);
      resetPose(dragon, dragonRest);

      // Quadril: só o balanço vertical e um avanço curto, sem deslocar a peça no tabuleiro.
      const srcHips = worldPos(source, "hips");
      const restHips = sourceRest.pos.get("hips")!;
      const hips = dragon.getObjectByName("hips")!;
      const hipsRest = dragonRest.localPos.get("hips")!;
      const bob = (srcHips.y - restHips.y) * SCALE * (spec.name === "Dragon_Breath" ? 0.25 : 1);
      const thrust = T.MathUtils.clamp((srcHips.z - restHips.z) * SCALE * 0.35, -0.06, 0.08);
      hips.position.set(hipsRest.x, hipsRest.y + bob, hipsRest.z + thrust);
      dragon.updateMatrixWorld(true);

      for (const [src, dst] of Object.entries(BONE_MAP)) {
        if (dst === "hips") continue;
        const delta = worldQuat(source, src).multiply(sourceRest.quat.get(src)!.clone().invert());
        // Pernas e braços entram com amplitude menor para o quadrúpede não abrir demais.
        const limb = /Upper|Lower|Paw/.test(dst);
        const slam = spec.name === "Dragon_Breath" ? 0.28 : 1;
      const amount = (limb ? 0.55 : dst === "head" ? 0.7 : 0.65) * slam;
        const scaled = new T.Quaternion().slerpQuaternions(new T.Quaternion(), delta, amount);
        const desired = scaled.multiply(dragonRest.quat.get(dst)!);
        setWorldQuat(dragon.getObjectByName(dst)!, desired);
      }

      // Pescoço acompanha o peito e a cabeça.
      const neck = dragon.getObjectByName("neck")!;
      neck.quaternion.copy(dragonRest.localQuat.get("neck")!);
      neck.rotateX((worldPos(source, "head").y - sourceRest.pos.get("head")!.y) * -0.08);

      const jawOpen =
        spec.name === "Dragon_Bite"
          ? 0.7 * pulse(t, 0.12, 0.42, 0.7)
          : spec.name === "Dragon_Breath"
            ? 0.15 * pulse(t, 0.05, 0.28, 0.42) + 0.75 * pulse(t, 0.32, 0.48, 0.82)
            : spec.name === "Idle_B"
              ? 0.35 * pulse(t, 0.2, 0.45, 0.75)
              : spec.name === "Hit_A"
                ? 0.25 * pulse(t, 0.05, 0.3, 0.8)
                : 0.04;
      dragon.getObjectByName("jaw")!.rotateX(jawOpen);

      const flap =
        spec.name === "Running_A" || spec.name === "Idle_B" || spec.name === "Dragon_Breath"
          ? Math.sin(t * Math.PI * 2) * (spec.name === "Running_A" ? 0.35 : 0.18)
          : spec.name === "Walking_A"
            ? Math.sin(t * Math.PI * 2) * 0.06
            : 0;
      const spread = spec.name === "Idle_B" || spec.name === "Dragon_Breath" ? 0.25 : spec.name === "Death_A" ? 0.4 : 0;
      for (const side of [1, -1] as const) {
        const wing = dragon.getObjectByName(side > 0 ? "wingL" : "wingR")!;
        const tip = dragon.getObjectByName(side > 0 ? "wingTipL" : "wingTipR")!;
        wing.rotateZ(side * (flap + spread));
        tip.rotateZ(side * flap * 0.6);
      }

      const wag = Math.sin(t * Math.PI * 2 + 0.4);
      const whip = spec.name === "Dragon_Tail_Slap" ? pulse(t, 0.2, 0.5, 0.9) : 0;
      for (let k = 1; k <= 5; k++) {
        const tail = dragon.getObjectByName(`tail${k}`)!;
        tail.rotateY(wag * 0.05 * k * 0.3 + whip * (k < 3 ? -0.45 : 0.35));
        tail.rotateX(whip * 0.12);
      }

      dragon.updateMatrixWorld(true);

      for (const leg of LEGS) {
        const rest = restFeet.get(leg.paw)!;
        const srcFoot = worldPos(source, leg.sourceFoot);
        const srcRest = sourceFootRest.get(leg.sourceFoot)!;
        const lift = Math.max(0, srcFoot.y - srcRest.y) * SCALE;
        const strideZ = T.MathUtils.clamp((srcFoot.z - srcRest.z) * SCALE * 0.22, -0.045, 0.045);
        const target = rest.clone();
        if (planted) {
          target.z += strideZ;
          target.y = rest.y + (spec.name === "Walking_A" ? lift * 0.45 : 0);
        } else {
          target.z += strideZ * 1.4;
          target.y = Math.max(rest.y, rest.y + lift * 0.7);
          if (spec.name === "Death_A") target.y = rest.y;
        }
        solveLeg(dragon, leg.upper, leg.lower, leg.paw, target, leg.pole);
      }

      // Garante que nada atravesse o chão depois da IK.
      const minY = skinnedMinY(dragon);
      if (minY < 0) {
        hips.position.y -= minY;
        dragon.updateMatrixWorld(true);
      }

      for (const name of dragonNames) {
        const node = dragon.getObjectByName(name)!;
        pose[name].q.push(node.quaternion.x, node.quaternion.y, node.quaternion.z, node.quaternion.w);
        pose[name].p.push(node.position.x, node.position.y, node.position.z);
      }
    }
    mixer.stopAllAction();

    const tracks: T.KeyframeTrack[] = [];
    for (const name of dragonNames) {
      tracks.push(new T.QuaternionKeyframeTrack(`${name}.quaternion`, times, pose[name].q));
      if (name === "hips") tracks.push(new T.VectorKeyframeTrack(`${name}.position`, times, pose[name].p));
    }
    const clip = new T.AnimationClip(spec.name, duration, tracks);
    out.push(clip.optimize());
  }

  resetPose(dragon, dragonRest);
  return out;
}
