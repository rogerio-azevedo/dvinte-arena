import * as T from "three";
import { joint, sculpt, type Point } from "../forja/sculpt";
import { optimizeBipedGeometry } from "../lote11/biped";
import { bakeUndeadClips } from "../lote17/undead";

const { sin, cos, PI } = Math;
const ease = (v: number) => T.MathUtils.smoothstep(v, 0, 1);
const pulse = (t: number, a: number, b: number, c: number) =>
  ease((t - a) / (b - a)) * ease((c - t) / (c - b));

export function buildGibberingOrb(impactCueMs: number) {
  const { rock, rod, curl, lit, finish } = sculpt();
  const plum = 0x4d1e53, flesh = 0x893365, fold = 0xb74273, lip = 0xe76978;
  const ink = 0x160e26, throat = 0x260b22, enamel = 0xffedbb;
  const amber = lit(0xffaf25), ice = lit(0x48ffde), white = lit(0xfffbdc);
  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body");
  rock(body, plum, [0, 0, 0], [0.533, 0.51, 0.52], [0, 0, 0], true);

  // Spherical coordinates keep each socket normal to the local surface.
  function socket(name: string, yaw: number, lat: number, roll: number, radius = 0.49) {
    const g = joint(body, name);
    g.rotation.set(-lat, yaw, roll, "YXZ");
    g.position.set(0, 0, radius).applyQuaternion(g.quaternion);
    return g;
  }
  for (let i = 0; i < 21; i++) {
    const yaw = i * 2.4, lat = Math.asin((i - 10) / 11);
    const x = sin(yaw) * cos(lat), z = cos(yaw) * cos(lat);
    rock(body, i % 3 ? flesh : 0x702760, [0.371 * x, 0.36 * sin(lat), 0.372 * z],
      [0.217, 0.182, 0.177], [lat, yaw, i], i % 4 === 0);
  }

  // Reuse the same cornea, iris and jaw meshes at different scales.
  const copies: [T.Group, T.Group][] = [];
  const eyes: T.Group[] = [], pupils: T.Group[] = [];
  function eye(parent: T.Group, radius: number, gold: boolean) {
    const i = eyes.length;
    const globe = joint(parent, "Eye" + i);
    globe.scale.setScalar(radius);
    const pupil = joint(globe, "Pupil" + i);
    if (i < 2) {
      rock(globe, plum, [0, 0, -0.23], [1.34, 1.22, 0.93], [0, 0, 0], true);
      rock(globe, fold, [0, 0, -0.06], [1.24, 1.12, 0.89], [0, 0, 0], true);
      rock(globe, ink, [0, 0, 0.088], [1.13, 1.013, 0.87], [0, 0, 0], true);
      rock(globe, gold ? 0xffe18a : 0xc9fdeb, [0, 0, 0.18], [1, 0.88, 0.87], [0, 0, 0], true);
      rock(pupil, gold ? 0xd25819 : 0x08758b, [0, 0, 0.905], [0.717, 0.761, 0.221], [0, 0, 0], true);
      rock(pupil, gold ? amber : ice, [0, 0, 1.014], [0.59, 0.677, 0.156], [0, 0, 0], true);
      rock(pupil, ink, [0, 0, 1.147], [0.219, 0.632, 0.098], [0, 0, 0], true);
      rock(pupil, white, [-0.147, 0.269, 1.238], [0.128, 0.128, 0.063]);
    } else {
      const source = gold ? 0 : 1;
      copies.push([eyes[source], globe], [pupils[source], pupil]);
    }
    eyes.push(globe);
    pupils.push(pupil);
  }

  // A triangular cluster in front, with smaller sentries along the flanks and crown.
  for (const [yaw, lat, r] of [
    [0, 0.267, 0.161], [-0.585, 0.156, 0.087], [0.621, 0.219, 0.074],
    [-0.47, 0.735, 0.074], [0.416, 0.704, 0.092], [1.26, -0.12, 0.098],
    [-1.31, -0.1, 0.103], [1.77, 0.52, 0.085], [-1.8, 0.58, 0.09],
    [2.4, 0.048, 0.123], [-2.37, 0.051, 0.111], [3.12, 0.459, 0.146],
    [2.99, -0.79, 0.083], [1.6, -0.84, 0.074], [-1.65, -0.85, 0.08], [0.21, 1.36, 0.097],
  ]) {
    eye(socket("Socket" + eyes.length, yaw, lat, 0, 0.509), r, eyes.length % 3 === 0);
  }
  joint(pupils[0], "Spell_Origin", [0, 0, 1.31]);
  const flare = joint(pupils[0], "Focus", [0, 0, 1.26]);
  rock(flare, white, [0, 0, 0], [0.29, 0.54, 0.05], [0, 0, 0], true);

  const jaws: T.Group[] = [], mouths: T.Group[] = [];
  for (const [yaw, lat, roll, width] of [
    [0, -0.353, -0.065, 0.322], [-0.931, -0.296, -0.81, 0.157], [0.94, -0.261, 0.95, 0.163],
    [-1.16, 0.399, 0.48, 0.121], [1.27, 0.39, -0.51, 0.121],
    [1.9, -0.224, -0.6, 0.164], [-1.94, -0.28, 0.41, 0.175], [3.117, -0.187, 0.158, 0.218],
    [2.55, 0.707, 0.43, 0.113], [-2.45, 0.705, -0.55, 0.106],
    [0.81, -0.987, 0.42, 0.116], [-0.76, -1.01, -0.39, 0.117],
  ]) {
    const i = mouths.length;
    const maw = socket("Mouth" + i, yaw, lat, roll, i ? 0.52 : 0.48);
    maw.scale.setScalar(width);
    const jaw = joint(maw, "Jaw" + i, [0, 0.046, -0.081]);
    if (!i) {
      rock(maw, fold, [0, 0, -0.098], [1.16, 0.653, 0.486], [0, 0, 0], true);
      rock(maw, throat, [0, -0.044, 0.015], [1.05, 0.585, 0.421], [0, 0, 0], true);
      rock(jaw, flesh, [0, -0.277, 0.189], [1.032, 0.343, 0.329], [0, 0, 0], true);
      rock(jaw, lip, [0, -0.247, 0.279], [0.926, 0.242, 0.292], [0, 0, 0], true);
      rock(jaw, 0xb22855, [0, -0.171, 0.27], [0.66, 0.169, 0.32], [0, 0, 0], true);
      for (let k = -5; k <= 5; k++) {
        const x = k * 0.163, z = 0.424 - x * x * 0.306;
        const y = 0.326 - 0.108 * x * x;
        rod(maw, enamel, [x, y, z - 0.065], [x * 0.939, y - (Math.abs(k) === 4 ? 0.53 : 0.271 + 0.064 * cos(k * 3)), z + 0.065], 0.085, 0.004, 6);
        if (k < 5) rod(jaw, enamel, [x + 0.08, -0.214, z + 0.088], [x + 0.067, 0.029 + 0.096 * sin(k * 4), z + 0.109], 0.081, 0.003, 6);
      }
    } else {
      copies.push([mouths[0], maw], [jaws[0], jaw]);
    }
    jaws.push(jaw);
    mouths.push(maw);
  }

  const stalks: { stalk: T.Group; tip: T.Group }[] = [], feelers: T.Group[] = [];
  for (const s of [-1, 1]) {
    // Curved paths fan out at four heights. The distal sockets aim independently.
    const paths: Point[][] = [
      [[0.152, 0.387, -0.04], [0.16, 0.62, -0.113], [0.35, 0.748, -0.164], [0.336, 0.881, -0.174]],
      [[0.312, 0.29, 0.024], [0.526, 0.41, -0.093], [0.722, 0.449, 0.03], [0.752, 0.585, 0.266]],
      [[0.385, 0.015, -0.108], [0.68, -0.014, -0.132], [0.852, 0.168, -0.035], [0.889, 0.126, -0.053]],
      [[0.316, -0.21, -0.063], [0.596, -0.326, -0.062], [0.705, -0.367, 0.067], [0.721, -0.231, 0.323]],
    ];
    paths.forEach(([base, ...rest], i) => {
      const stalk = joint(body, "Stalk" + stalks.length, [s * base[0], base[1], base[2]]);
      const path: Point[] = rest.map(([x, y, z]) => [s * (x - base[0]), (y - base[1]) * (s < 0 ? 1.02 : 0.918), z - base[2]]);
      curl(stalk, flesh, [[0, 0, 0], ...path], [0.117, 0.067, 0.05, 0.071]);
      curl(stalk, fold, [[0, 0, 0], ...path].map(([x, y, z]): Point => [x, y + 0.015, z + 0.043]), [0.042, 0.029, 0.017, 0.023]);
      const tip = joint(stalk, "Tip" + stalks.length, path[2]);
      eye(tip, [0.104, 0.098, 0.092, 0.08][i], i % 2 === 1);
      stalks.push({ stalk, tip });
    });
    for (let i = 0; i < 3; i++) {
      const tendril = joint(body, "Tendril" + feelers.length, [s * (0.116 + 0.119 * i), -0.34 + i * 0.044, -0.084 * i]);
      curl(tendril, i === 1 ? fold : flesh, [[0, 0, 0], [s * 0.057, -0.191, -0.008],
        [s * (0.03 + i * 0.082), -0.368, 0.06], [s * (0.153 + i * 0.105), -0.433, 0.102],
        [s * (0.186 + i * 0.132), -0.339, 0.168]], [0.1, 0.061, 0.036, 0.021, 0.001]);
      feelers.push(tendril);
    }
  }
  finish();
  optimizeBipedGeometry(root);
  // Share buffers, including the unlit iris highlights, without copying articulated children.
  for (const [source, dest] of copies) {
    for (const child of source.children) {
      if (child instanceof T.Mesh) dest.add(child.clone());
      else if (child.name.endsWith("Light")) {
        const light = child.clone();
        light.name = dest.name + "Light";
        dest.add(light);
      }
    }
  }

  function pose(name: string, t: number) {
    const idle = name === "Idle", walk = name === "Walk", attack = name === "Attack";
    const u = idle || walk ? 2 * PI * t : 0;
    const load = attack ? pulse(t, 0, 0.31, 0.5) : 0;
    const shoot = attack ? pulse(t, 0.31, 0.5, 0.94) : 0;
    const hit = name === "Hit" ? pulse(t, 0, 0.26, 1) : 0;
    const fall = name === "Death" ? ease((t - 0.13) / 0.73) : 0;
    body.rotation.set(0.038 * sin(u) + 0.084 * shoot - 0.135 * load - 0.294 * hit, 0.125 * sin(u), 0.043 * sin(2 * u) + 0.219 * hit + 0.221 * fall);
    body.position.set(0, 0, 0.291 * shoot - 0.134 * load - 0.129 * hit);
    body.scale.set(1 + 0.06 * load, 1 - 0.205 * fall + 0.026 * sin(u), 1);
    stalks.forEach(({ stalk, tip }, i) => {
      const s = i < 4 ? -1 : 1, k = i % 4;
      const tilt = 0.124 * sin(u + i * 1.74) - 0.26 * load + 0.49 * shoot - 0.42 * hit;
      stalk.rotation.set(tilt, -s * (0.184 * cos(u + i) + 0.659 * shoot - 0.33 * load), s * (0.105 * sin(u + i) + 0.21 * load - fall * (1.96 - 0.48 * k)));
      tip.quaternion.copy(stalk.quaternion).invert();
      tip.rotateY(s * (0.236 + 0.19 * sin(u + i) - 0.591 * shoot));
      tip.rotateX(0.144 * cos(u + i) + (0.32 - 0.113 * k) * shoot);
    });
    feelers.forEach((f, i) => {
      const s = i < 3 ? -1 : 1;
      f.rotation.set(0.232 * sin(u + i) + (walk ? 0.64 : 0) - 0.28 * shoot, 0, s * (0.19 * cos(u + i) + 0.297 * load + 1.25 * fall));
    });
    eyes.forEach((e, i) => {
      const blink = idle ? pulse(t, 0.036 + (i * 0.213) % 0.799, 0.096 + (i * 0.213) % 0.799, 0.156 + (i * 0.213) % 0.799) : 0;
      e.scale.y = e.scale.x * (1 - 0.799 * blink - 0.36 * hit - 0.906 * fall + 0.108 * shoot);
      pupils[i].rotation.set((i ? 0.185 * cos(u + i) : 0.083 * sin(u)) * (1 - shoot), 0.249 * sin(u + i * 1.753) * (1 - shoot), 0);
    });
    flare.scale.setScalar(0.001 + (attack ? pulse(t, 0.18, 0.5, 0.604) : 0));
    jaws.forEach((j, i) => {
      const chatter = 0.5 + 0.5 * sin(u * (2 + i % 3) + i * 1.55);
      j.rotation.x = 0.042 + 0.32 * chatter + 0.285 * load - 0.122 * shoot + 0.373 * hit + 0.23 * fall;
      j.position.z = -0.081 + 0.36 * j.rotation.x;
      j.position.y = 0.046 - 0.16 * j.rotation.x;
    });
    root.updateMatrixWorld(true);
    const lift = (walk ? 0.156 : 0.035) + 0.063 * (1 - cos(u)) + 0.098 * load;
    body.position.y = lift * (1 - fall) + 0.012 * fall - new T.Box3().setFromObject(root, true).min.y;
  }
  const clips = bakeUndeadClips(root, pose, {
    Idle: 2.15, Walk: 0.98, Attack: impactCueMs / 500, Hit: 0.58, Death: 1.12,
  }, true);
  return { root, clips };
}
