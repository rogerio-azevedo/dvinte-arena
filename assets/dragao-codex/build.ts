import { copyFileSync, readFileSync } from "node:fs";
import * as T from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { exportGlb } from "../../scripts/tokens/export";
import { addPositionTrack, addRotationTrack } from "../../scripts/tokens/clips";
import { dragon } from "./dragon";
import type { Point } from "./mesh";

const mesh = dragon();
const rest = (name: string) => mesh.skeleton.getBoneByName(name)!.position;
const { sin, cos, PI } = Math;
const smooth = (a: number, b: number, t: number) => T.MathUtils.smoothstep(t, a, b);

function adapt(source: T.AnimationClip, name: string) {
  const clip = new T.AnimationClip(name, source.duration, []);
  const track = source.tracks.find((t) => t.name === "hips.position")!;
  const sample = track.InterpolantFactoryMethodLinear();
  const times = Array.from(track.times);
  const poses = times.map((time) => {
    const t = time / clip.duration,
      phase = 2 * PI * t;
    // Retain KayKit timing and hip curves. Keep the root fixed for board movement.
    const [, y, z] = sample.evaluate(time);
    const alert = name === "Idle_B",
      run = name === "Running_A";
    const dodge = name === "Dodge_Backward" ? -z * 0.28 * (1 - smooth(0.45, 1, t)) : 0;
    const idle = name === "Idle_A",
      walk = name === "Walking_A" || run,
      fire = name === "Dragon_Breath";
    const recoil = name === "Hit_A" ? -z / 0.3 : 0;
    const fall = name === "Death_A" ? T.MathUtils.clamp((0.96 - y) / 0.38, 0, 1) : 0;
    const bite = name === "Dragon_Bite" ? z : 0;
    const inhale = fire ? smooth(0, 0.32, t) * (1 - smooth(0.32, 0.5, t)) : 0;
    const exhale = fire ? smooth(0.32, 0.48, t) * (1 - smooth(0.71, 0.98, t)) : 0;
    const bob = alert
      ? (y - 0.84) * 0.38
      : run
        ? (y - 0.97) * 0.45
        : idle
          ? (y - 0.96) * 0.56
          : walk
            ? (y - 0.95) * 0.69
            : 0;
    const slash = name === "Dragon_Claw" ? smooth(0.1, 0.39, t) * (1 - smooth(0.42, 0.78, t)) : 0;
    const strike = name === "Dragon_Claw" ? smooth(0.34, 0.52, t) * (1 - smooth(0.52, 0.85, t)) : 0;
    const whip =
      name === "Dragon_Tail_Slap"
        ? smooth(0.26, 0.58, t) * (1 - smooth(0.63, 0.98, t)) - 0.26 * sin(PI * t)
        : 0;
    const lift = bob + 0.14 * dodge - 0.266 * fall - 0.054 * recoil + 0.11 * inhale - 0.066 * bite;
    const thrust = -dodge + bite * 0.293 - 0.127 * recoil + 0.092 * exhale;
    const pitch = 0.13 * bite - 0.081 * recoil + 0.142 * fall - 0.097 * inhale;
    const open = fire
      ? 0.59 * exhale
      : name === "Dragon_Bite"
        ? 0.61 * smooth(0.11, 0.395, t) * (1 - smooth(0.46, 0.584, t))
        : 0;
    return {
      run,
      alert,
      dodge,
      slash,
      strike,
      whip,
      phase,
      walk,
      fall,
      recoil,
      bite,
      inhale,
      exhale,
      bob,
      lift,
      thrust,
      pitch,
      open,
      sway: alert ? 2.7 * sin(phase) : idle ? sin(phase) : 0,
      stride: walk ? sin(phase) : 0,
    };
  });
  type Pose = (typeof poses)[number];
  const turn = (bone: string, fn: (p: Pose) => Point) => addRotationTrack(clip, bone, times, poses.map(fn));
  const move = (bone: string, fn: (p: Pose) => Point) =>
    addPositionTrack(
      clip,
      bone,
      times,
      poses.map((p) => {
        const [x, y, z] = fn(p),
          o = rest(bone);
        return [x + o.x, y + o.y, z + o.z];
      }),
    );
  move("hips", (p) => [0.044 * p.stride, p.lift, p.thrust]);
  turn("hips", (p) => [p.pitch, 0.045 * p.stride - 0.224 * p.strike + 0.41 * p.whip, -0.033 * p.stride]);
  turn("neck", (p) => [
    0.366 * p.bite + 0.49 * p.fall - 0.277 * p.inhale + 0.166 * p.exhale - 0.25 * p.recoil,
    0.066 * p.sway - 0.145 * p.dodge + 0.28 * p.fall - 0.042 * p.stride,
    0,
  ]);
  turn("head", (p) => [
    -0.23 * p.bite - 0.36 * p.open - 0.58 * p.bob + 0.171 * p.recoil + 0.162 * p.exhale - 0.116 * p.fall,
    0.072 * p.sway + 0.18 * p.fall,
    0.11 * p.recoil + 0.33 * p.fall + 0.034 * p.sway,
  ]);
  turn("jaw", (p) => [p.open + 0.24 * p.recoil + 0.34 * p.inhale - 0.51 * p.bob, 0, 0]);
  clip.tracks.push(
    new T.VectorKeyframeTrack(
      "Spell_Origin.scale",
      times,
      poses.flatMap((p) => {
        const extent = 0.0001 + p.exhale * (0.93 + 0.069 * sin(p.phase * 7));
        return [extent, extent, extent];
      }),
    ),
  );
  for (const s of [-1, 1]) {
    turn("wing" + s, (p) => [
      -0.068 * p.fall - 0.12 * p.bite,
      0,
      s *
        (p.bob * 1.74 -
          0.51 * p.dodge -
          0.29 * p.bite -
          0.224 * p.exhale -
          0.147 * p.recoil -
          0.373 * p.fall),
    ]);
    turn("fan" + s, (p) => [
      0.069 * p.sway - 0.02 * p.fall,
      s * (0.074 * p.sway + 0.13 * p.exhale),
      s * (0.055 * p.stride - 0.129 * p.bite),
    ]);
    for (const front of [true, false]) {
      const id = (front ? "fore" : "hind") + s;
      const claw = front && s === -1 ? 1 : 0;
      const phase = (p: Pose) => p.phase + (front ? 0 : PI) + s * (p.run ? 0.38 : PI / 2);
      const step = (p: Pose) => (p.walk ? (p.run ? 0.339 : 0.209) * cos(phase(p)) : 0) - p.dodge;
      const up = (p: Pose) =>
        p.walk ? (p.run ? 0.256 : 0.155) * Math.max(0, -sin(phase(p))) ** 2 : 0.21 * p.dodge;
      move(id + "Paw", (p) => [
        s * 0.095 * p.fall + claw * (0.52 * p.strike - 0.25 * p.slash),
        up(p) + claw * (0.814 * p.slash + 0.14 * p.strike),
        step(p) + claw * (0.314 * p.slash + 0.71 * p.strike) + p.fall * (front ? 0.24 : -0.21),
      ]);
      move(id + "Knee", (p) => [
        s * 0.202 * p.fall - 0.24 * claw * p.slash,
        0.53 * (up(p) + p.lift) - 0.098 * p.fall + 0.24 * claw * p.slash,
        0.65 * step(p) +
          0.45 * p.thrust +
          0.56 * p.strike * claw +
          (front ? -1 : 1) * (0.08 * p.fall + up(p) * 0.62),
      ]);
    }
  }
  for (let i = 1; i <= 7; i++) {
    turn("tail" + i, (p) => [
      i === 1 ? -p.pitch + 0.153 * p.fall + 0.064 * Math.max(0, p.whip) + 0.13 * p.recoil : 0.029 * p.sway,
      (0.057 * p.sway + 0.044 * p.stride) * cos(i * 0.57) +
        0.031 * p.bite +
        (i === 1 ? -1.45 : i < 4 ? -0.53 : 0.48) * p.whip,
      0.019 * p.recoil,
    ]);
  }
  clip.resetDuration();
  if (name === "Dodge_Backward") {
    for (const track of clip.tracks) track.scale(2);
    clip.resetDuration();
  }
  return clip.optimize();
}

async function build() {
  const clips = new Map<string, T.AnimationClip>();
  for (const file of ["General", "MovementBasic", "MovementAdvanced", "CombatMelee"]) {
    const bytes = readFileSync(
      "public/minis/KayKit_Character_Animations_1.1/Animations/gltf/Rig_Large/Rig_Large_" + file + ".glb",
    );
    const gltf = await new GLTFLoader().parseAsync(new Uint8Array(bytes).buffer, "");
    for (const c of gltf.animations) clips.set(c.name, c);
  }
  const animations = ["Idle_A", "Walking_A", "Hit_A", "Death_A"].map((name) => adapt(clips.get(name)!, name));
  animations.push(
    adapt(clips.get("Melee_1H_Stab")!, "Dragon_Bite"),
    adapt(clips.get("Melee_1H_Slash")!, "Dragon_Breath"),
    adapt(clips.get("Melee_Unarmed_Punch")!, "Dragon_Claw"),
    adapt(clips.get("Melee_2H_Attack")!, "Dragon_Tail_Slap"),
  );
  animations.push(
    adapt(clips.get("Idle_B")!, "Idle_B"),
    adapt(clips.get("Running_A")!, "Running_A"),
    adapt(clips.get("Dodge_Backwards")!, "Dodge_Backward"),
  );
  const path = "assets/dragao-codex/dragao-vermelho.glb";
  const bytes = await exportGlb(mesh, animations, path);
  copyFileSync(path, "public/minis/tokens/monsters/dragao-codex.glb");
  console.log(
    path,
    bytes,
    mesh.geometry.index!.count / 3,
    mesh.skeleton.bones.length,
    animations.map((c) => [c.name, c.duration]),
  );
}
void build();
