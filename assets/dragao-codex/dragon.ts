import * as T from "three";
import { Sculpt, vec, type Point } from "./mesh";

const red = "#d53328",
  scarlet = "#f34b29",
  ruby = "#ac1d28",
  dark = "#67162a",
  wine = "#43142a";
const gold = "#ed9a41",
  cream = "#ffcf78",
  bone = "#ffe3ad",
  tip = "#fff4d0",
  black = "#24111f";
const sides = [-1, 1];

function head(m: Sculpt, neck: T.Bone) {
  const skull = m.joint("head", [0, 1.72, 1.01], neck);
  const jaw = m.joint("jaw", [0, 1.6, 1.27], skull);
  m.sweep(
    skull,
    red,
    [
      [0, 1.83, 0.65, 0.29, 0.32],
      [0, 1.87, 0.86, 0.57, 0.49],
      [0, 1.87, 1.22, 0.65, 0.53],
      [0, 1.83, 1.46, 0.56, 0.4],
      [0, 1.8, 1.58, 0.39, 0.24],
    ],
    12,
    undefined,
    0.76,
  );
  m.sweep(
    skull,
    scarlet,
    [
      [0, 1.75, 1.32, 0.47, 0.24],
      [0, 1.73, 1.66, 0.405, 0.19],
      [0, 1.74, 1.94, 0.45, 0.215],
      [0, 1.73, 2.07, 0.36, 0.15],
    ],
    12,
    undefined,
    0.56,
  );
  m.sweep(
    skull,
    black,
    [
      [0, 1.58, 1.25, 0.42, 0.09],
      [0, 1.545, 1.74, 0.43, 0.065],
      [0, 1.56, 2.03, 0.36, 0.035],
    ],
    10,
    undefined,
    0.6,
  );
  m.sweep(
    jaw,
    gold,
    [
      [0, 1.54, 1.15, 0.36, 0.16],
      [0, 1.46, 1.46, 0.445, 0.14],
      [0, 1.445, 1.85, 0.39, 0.105],
      [0, 1.47, 2, 0.31, 0.07],
    ],
    10,
    undefined,
    0.63,
  );
  m.oval(jaw, "#c64a46", [0, 1.53, 1.68], [0.36, 0.035, 0.34]);
  for (const s of sides) {
    // Recessed amber eyes, vertical pupils and a swept brow.
    for (const [color, x, y, z, w, h, d] of [
      [wine, 0.456, 1.934, 1.494, 0.202, 0.165, 0.081],
      ["#ffb21a", 0.465, 1.93, 1.515, 0.161, 0.129, 0.073],
      [black, 0.454, 1.925, 1.574, 0.045, 0.11, 0.045],
      [tip, 0.437, 1.969, 1.62, 0.023, 0.023, 0.015],
    ] as const)
      m.oval(skull, color, [s * x, y, z], [w, h, d], [0, s * 0.68, s * 0.25], 12);
    m.sweep(
      skull,
      scarlet,
      [
        [s * 0.225, 1.99, 1.68, 0.034],
        [s * 0.4, 2.049, 1.565, 0.1],
        [s * 0.58, 2.15, 1.388, 0.13],
        [s * 0.735, 2.25, 1.08, 0.012],
      ],
      8,
    );
    m.oval(skull, ruby, [s * 0.25, 1.877, 2.005], [0.102, 0.074, 0.075]);
    m.oval(skull, black, [s * 0.25, 1.91, 2.04], [0.063, 0.05, 0.05]);
    for (const [z, x, len] of [
      [1.91, 0.36, 0.177],
      [1.73, 0.407, 0.105],
      [1.53, 0.431, 0.079],
    ]) {
      m.sweep(
        skull,
        tip,
        [
          [s * x, 1.59, z, 0.059],
          [s * x, 1.54, z, 0.056],
          [s * x, 1.56 - len, z - 0.03, 0.003],
        ],
        7,
      );
    }
    // Ridged, swept horns and a fan of cheek spines.
    m.sweep(
      skull,
      ruby,
      [
        [s * 0.38, 2.08, 1.02, 0.245],
        [s * 0.5, 2.29, 0.83, 0.196],
      ],
      9,
    );
    m.sweep(
      skull,
      bone,
      [
        [s * 0.45, 2.2, 0.91, 0.193],
        [s * 0.576, 2.389, 0.705, 0.151],
        [s * 0.642, 2.49, 0.459, 0.093],
        [s * 0.666, 2.64, 0.269, 0.007],
      ],
      9,
    );
    m.sweep(
      skull,
      gold,
      [
        [s * 0.481, 2.237, 0.873, 0.207],
        [s * 0.53, 2.3, 0.804, 0.186],
      ],
      9,
    );
    for (let i = 0; i < 3; i++) {
      const y = 1.97 - i * 0.193;
      m.sweep(
        skull,
        i === 1 ? scarlet : ruby,
        [
          [s * 0.455, y, 1.302, 0.17],
          [s * 0.63, y, 1.086, 0.165],
          [s * (0.89 - i * 0.051), y + 0.18 - i * 0.16, 0.73, 0.008],
        ],
        7,
      );
    }
    m.sweep(
      skull,
      red,
      [
        [s * 0.45, 1.81, 1.55, 0.05],
        [s * 0.564, 1.775, 1.336, 0.145],
        [s * 0.682, 1.741, 1.03, 0.012],
      ],
      8,
    );
  }
  for (let i = 0; i < 3; i++) {
    const y = [2.14, 2.3, 2.31][i],
      z = 1.53 - 0.28 * i;
    m.sweep(
      skull,
      i === 0 ? cream : gold,
      [
        [0, y - 0.055, z, 0.12],
        [0, y + 0.085, z - 0.071, 0.088],
        [0, y + 0.211 + i * 0.055, z - 0.195, 0.006],
      ],
      7,
    );
  }
  const flame = m.joint("Spell_Origin", [0, 1.51, 1.91], skull);
  for (const s of [-1, 0, 1]) {
    const x = s * 0.31;
    m.sweep(
      flame,
      s === 0 ? "#ffbe1b" : "#ff5212",
      [
        [0, 1.51, 1.91, 0.04],
        [x * 0.5, 1.4, 2.48, 0.14],
        [x, 1.31, 2.88, 0.21],
        [x * 1.52, 1.36, 3.24, 0.148],
        [x * 2, 1.55, 3.55 + (s === 0 ? 0.4 : 0), 0.004],
      ],
      7,
    );
    m.sweep(
      flame,
      "#fff387",
      [
        [0, 1.5, 2, 0.08],
        [x, 1.42, 2.79, 0.152],
        [x * 1.4, 1.66, 3.2, 0.006],
      ],
      6,
    );
  }
  return flame;
}

function wing(m: Sculpt, body: T.Bone, s: number) {
  const shoulder = m.joint("wing" + s, [s * 0.355, 1.19, 0.17], body);
  const wrist: Point = [s * 1.21, 2.412, -0.12];
  const fan = m.joint("fan" + s, wrist, shoulder);
  const tips: Point[] = [
    [s * 2.05, 1.84, -1.39],
    [s * 1.763, 1.126, -1.52],
    [s * 1.34, 0.76, -1.413],
    [s * 0.87, 0.649, -1.176],
    [s * 0.37, 0.93, -0.54],
  ];
  const apex = vec(wrist);
  const rib = (i: number, t: number) =>
    apex
      .clone()
      .lerp(vec(tips[i]), t)
      .add(new T.Vector3(s * 0.096, 0.169, -0.045).multiplyScalar(Math.sin(Math.PI * t)));
  for (let i = 0; i < tips.length; i++) {
    if (i > 0) {
      // Bow the sail between the fingers, with a scallop along the trailing edge.
      function sail(t: number, f: number) {
        const lift = Math.sin(Math.PI * f);
        const r = t - 0.125 * lift * t ** 4;
        return rib(i - 1, r)
          .lerp(rib(i, r), f)
          .addScaledVector(new T.Vector3(-s * 0.048, 0.008, -0.113), lift * Math.sin(Math.PI * r));
      }
      for (let k = 0; k < 5; k++)
        for (let j = 0; j < 5; j++) {
          const a = sail(k / 5, j / 5),
            b = sail(k / 5, (j + 1) / 5),
            c = sail((k + 1) / 5, j / 5),
            d = sail((k + 1) / 5, (j + 1) / 5);
          const color = [wine, "#84203a", "#ab2535", "#c53931", "#ec6037"][k];
          if (k) m.triangle(color, [a, b, c], [fan, fan, fan]);
          m.triangle(color, [c, b, d], [fan, fan, fan]);
        }
    }
    const radius = i === 0 ? 0.103 : 0.061;
    m.sweep(
      fan,
      i === 0 ? red : dark,
      Array.from({ length: 6 }, (_, j) => [...rib(i, j / 5).toArray(), radius * (1 - (0.88 * j) / 5)]),
      7,
    );
  }
  m.sweep(
    shoulder,
    red,
    [
      [s * 0.31, 1.13, 0.145, 0.176],
      [s * 0.755, 1.58, -0.54, 0.13],
      [s * 0.967, 2.054, -0.375, 0.099],
      [...wrist, 0.108],
    ],
    9,
  );
  m.sweep(
    fan,
    bone,
    [
      [...wrist, 0.092],
      [s * 1.258, 2.568, -0.038, 0.059],
      [s * 1.253, 2.681, 0.088, 0.004],
    ],
    7,
  );
  m.oval(fan, scarlet, wrist, [0.147, 0.116, 0.143]);
}

function leg(m: Sculpt, root: T.Bone, body: T.Bone, s: number, front: boolean) {
  const id = (front ? "fore" : "hind") + s;
  const x = s * (front ? 0.46 : 0.502),
    z = front ? 0.52 : -0.55;
  const hip: Point = [x * 0.85, 0.904, z];
  const bend: Point = [x * 1.16, 0.551, z + (front ? -0.176 : 0.161)];
  const ankle: Point = [x * 1.19, 0.16, z + (front ? 0.09 : -0.135)];
  const knee = m.joint(id + "Knee", bend, root);
  const foot = m.joint(id + "Paw", ankle, root);
  m.sweep(
    body,
    front ? red : ruby,
    [
      [...hip, 0.268],
      [x * 1.1, 0.72, (z + bend[2]) / 2, front ? 0.235 : 0.337],
      [...bend, front ? 0.18 : 0.226],
      [x * 1.16, 0.396, (bend[2] + ankle[2]) / 2, 0.16],
      [...ankle, 0.147],
    ],
    9,
    [body, body, knee, knee, foot],
  );
  m.oval(body, front ? scarlet : red, hip, front ? [0.224, 0.274, 0.284] : [0.308, 0.379, 0.399]);
  m.sweep(
    knee,
    ruby,
    [
      [bend[0], 0.47, bend[2], 0.18],
      [ankle[0], 0.291, ankle[2], 0.207],
      [...ankle, 0.194],
    ],
    9,
    [knee, foot, foot],
  );
  m.sweep(
    foot,
    red,
    [
      [ankle[0], 0, ankle[2] + 0.072, 0.216, 0.259],
      [ankle[0], 0.126, ankle[2] + 0.074, 0.238, 0.278],
      [ankle[0], 0.24, ankle[2] + 0.05, 0.186, 0.204],
      [ankle[0], 0.275, ankle[2], 0.11, 0.135],
    ],
    10,
  );
  for (let i = -1; i <= 1; i++) {
    const tx = ankle[0] + i * 0.134,
      tz = ankle[2] + 0.242 - 0.041 * Math.abs(i);
    m.oval(foot, scarlet, [tx, 0.111, tz], [0.1, 0.109, 0.128], undefined, 8);
    m.sweep(
      foot,
      bone,
      [
        [tx, 0.11, tz + 0.046, 0.076],
        [tx + i * 0.013, 0.096, tz + 0.131, 0.065],
        [tx + i * 0.03, 0.021, tz + 0.226, 0.008],
      ],
      7,
    );
  }
}

function tail(m: Sculpt, body: T.Bone) {
  const curve: [number, number, number, number][] = [
    [0, 0.927, -0.554, 0.386],
    [0, 0.695, -1.051, 0.307],
    [0.114, 0.439, -1.446, 0.242],
    [0.428, 0.287, -1.767, 0.185],
    [0.889, 0.24, -1.874, 0.142],
    [1.292, 0.29, -1.716, 0.104],
    [1.5, 0.422, -1.372, 0.082],
    [1.501, 0.56, -1.033, 0.059],
  ];
  const joints = [body];
  for (let i = 1; i < curve.length; i++) {
    const [x, y, z, r] = curve[i];
    const j = m.joint("tail" + i, [x, y, z], joints[i - 1]);
    joints.push(j);
    if (i < 7)
      m.sweep(
        j,
        gold,
        [
          [x, y + r * 0.566, z, r * 0.496],
          [x, y + 1.27 * r, z, r * 0.335],
          [x + r * 0.14, y + 1.83 * r, z - r * 0.5, 0.005],
        ],
        7,
      );
  }
  m.sweep(body, red, curve, 10, joints);
  m.sweep(
    joints[7],
    ruby,
    [
      [1.51, 0.532, -1.156, 0.08],
      [1.51, 0.618, -0.957, 0.192, 0.119],
      [1.466, 0.724, -0.824, 0.125, 0.087],
      [1.342, 0.965, -0.726, 0.006],
    ],
    7,
  );
}

export function dragon() {
  const m = new Sculpt();
  const root = m.joint("root", [0, 0, 0]);
  const body = m.joint("hips", [0, 0.885, -0.28], root);
  const neck = m.joint("neck", [0, 1.067, 0.425], body);
  m.sweep(
    body,
    red,
    [
      [0, 0.851, -1.046, 0.242, 0.287],
      [0, 0.851, -0.682, 0.528, 0.484],
      [0, 0.89, -0.184, 0.574, 0.514],
      [0, 0.95, 0.382, 0.545, 0.554],
      [0, 1.205, 0.656, 0.432, 0.432],
      [0, 1.512, 0.749, 0.345, 0.358],
      [0, 1.821, 0.962, 0.347, 0.329],
    ],
    12,
    [body, body, body, body, neck, neck, neck],
  );
  for (let i = 0; i < 6; i++) {
    const y = 0.534 + i * 0.185,
      z = [0.529, 0.74, 0.861, 0.968, 1.063, 1.119][i],
      w = [0.29, 0.383, 0.39, 0.327, 0.292, 0.257][i];
    const j = i < 3 ? body : neck;
    m.sweep(
      j,
      i % 2 === 0 ? gold : cream,
      [
        [0, y - 0.115, z - 0.052, w * 0.551, 0.088],
        [0, y, z, w, 0.152],
        [0, y + 0.12, z + 0.029, w * 0.94, 0.122],
      ],
      10,
      undefined,
      0.77,
    );
  }
  for (let i = 0; i < 6; i++) {
    const z = 0.529 - 0.282 * i,
      y = [1.507, 1.421, 1.356, 1.314, 1.213, 1.038][i];
    m.sweep(
      body,
      ruby,
      [
        [0, y - 0.107, z, 0.159],
        [0, y + 0.106, z - 0.041, 0.123],
        [0, y + 0.29, z - 0.218, 0.007],
      ],
      7,
    );
  }
  for (const s of sides) {
    wing(m, body, s);
    for (const front of [true, false]) leg(m, root, body, s, front);
  }
  tail(m, body);
  const flame = head(m, neck);
  const mesh = m.finish();
  // Bind before shrinking the fire so its inverse bind matrix stays invertible.
  flame.scale.setScalar(0.0001);
  return mesh;
}
