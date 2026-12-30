import * as T from "three";
import { joint, sculpt, type Point } from "../forja/sculpt";
import { bakeUndeadClips } from "../lote17/undead";
import { optimizeBipedGeometry } from "../lote11/biped";

const { sin, cos, PI } = Math;
const tau = PI * 2;
const sides = [-1, 1];
type Species = "purple-worm" | "frost-worm" | "remorhaz";

// Cross sections along local +Z. Raised lip, dark intersegment and pale belly.
function ring(node: T.Group, radius: number, half: number, palette: number[], upright: boolean) {
  const [hide, fold, edge, ventral] = palette;
  const xyz: number[] = [],
    rgb: number[] = [],
    indices: number[] = [];
  const steps = radius < 0.24 ? 12 : 16;
  const profile = [
    [-1.63, 0, fold],
    [-1.48, 0.72, fold],
    [-1.05, 0.9, fold],
    [-0.85, 1.025, edge],
    [-0.59, 1.055, hide],
    [0.13, 1.01, hide],
    [0.7, 0.95, hide],
    [1, 0.84, fold],
    [1.55, 0.6, fold],
    [1.64, 0, fold],
  ];
  profile.forEach(([z, r, c], j) => {
    for (let i = 0; i < steps; i++) {
      const a = (tau * i) / steps,
        y = sin(a),
        belly = upright && y < -0.63;
      const rad = r * radius * (1 + 0.028 * cos(6 * a));
      xyz.push(rad * cos(a), rad * y, half * z + (belly ? 0.036 * cos(a * 2) : 0));
      rgb.push(
        ...new T.Color(belly && c === hide ? ventral : c).multiplyScalar(0.86 + 0.14 * cos(3 * a)).toArray(),
      );
      const k = j * steps + i,
        l = j * steps + ((i + 1) % steps);
      if (j) indices.push(k - steps, l - steps, k, k, l - steps, l);
    }
  });
  const geo = new T.BufferGeometry();
  geo.setIndex(indices);
  geo.setAttribute("position", new T.Float32BufferAttribute(xyz, 3));
  geo.setAttribute("color", new T.Float32BufferAttribute(rgb, 3));
  geo.computeVertexNormals();
  node.add(
    new T.Mesh(geo, new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.52, metalness: 0.1 })),
  );
}

export function buildTitan(id: Species, cue: number) {
  const frost = id === "frost-worm",
    purple = id === "purple-worm",
    hot = id === "remorhaz";
  const palette = purple
    ? [0x743f93, 0x311e49, 0xc482ba, 0xc6938c]
    : frost
      ? [0x529cc1, 0x16385e, 0xbbf5ff, 0xcaedee]
      : [0x235583, 0x13273f, 0x59b3cc, 0xe7b772];
  const [hide, fold, edge, belly] = palette;
  const { rock, rod, loop, lit, finish } = sculpt();
  const glow = lit(hot ? 0xff8726 : frost ? 0x95faff : 0xffbc39),
    ivory = frost ? 0xedffff : 0xffe5ad;
  const black = 0x160f24,
    gum = frost ? 0x336592 : 0x982949;
  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body");
  const head = joint(body, "Head");
  const oval = (n: T.Group, c: number, p: Point, r: Point, rot: Point = [0, 0, 0]) =>
    rock(n, c, p, r, rot, true);
  const spine = (n: T.Group, a: Point, b: Point, c: Point, r: number, col: number, tip: number) => {
    rod(n, col, a, b, r, r * 0.61, 5);
    rod(n, tip, b, c, r * 0.62, 0.001, 5);
  };
  const crest = (n: T.Group, r: number, i: number) => {
    if (hot) {
      rock(n, 0xc43718, [0, r, 0.01], [0.16, 0.17, 0.18]);
      spine(n, [0, r, 0.03], [0, r + 0.17, -0.056], [0, r + 0.26, -0.165], 0.105, glow, 0xffdd65);
    }
    for (const s of sides) {
      const h = (frost ? 0.374 : hot ? 0.15 : 0.135) * (1 + 0.18 * sin(i * 2));
      const col = frost ? 0x7cdafa : hot ? 0xc6391d : 0x482452;
      spine(
        n,
        [s * r * 0.67, r * 0.53, 0],
        [s * (r * 0.8 + h * 0.28), r * 0.69 + h * 0.45, -0.065],
        [s * (r * 0.82 + h * 0.57), r * 0.67 + h, -0.168],
        frost ? 0.092 : 0.066,
        col,
        frost ? ivory : hot ? glow : edge,
      );
      if (i % 2 === 0) rock(n, hot ? glow : edge, [s * r * 0.94, 0.028, 0], [0.04, 0.063, 0.072]);
    }
  };
  const thickness = purple ? 0.416 : frost ? 0.37 : 0.32;
  const tailPath = new T.CatmullRomCurve3(
    [
      [0, 0.34, -0.14],
      [0.32, 0.31, -0.74],
      [0.95, 0.286, -0.49],
      [1, 0.249, 0.32],
      [0.48, 0.219, 0.89],
      [-0.39, 0.196, 0.93],
      [-0.94, 0.183, 0.55],
      [-1, 0.22, -0.11],
      purple ? [-1.1, 0.88, -0.49] : [-0.82, 0.14, -0.65],
      purple ? [-1.08, 1.43, -0.174] : [-0.45, 0.116, -0.93],
    ].map((p) => new T.Vector3(...p)),
  );
  const trail = tailPath.getSpacedPoints(17);
  for (const p of trail) {
    if (purple) p.x *= -1.14;
    if (frost) {
      p.x *= 1.16;
      p.z *= 0.86;
    }
    if (hot) {
      p.x *= 1.15;
      p.z *= 1.16;
    }
  }
  const tail = trail.map((p, i) => {
    const n = joint(body, "Tail_" + i);
    if (purple && i > 13) n.up.set(1, 0, 0);
    const r = thickness * (purple ? 0.93 - (0.68 * i) / 17 : 0.93 - 0.62 * (i / 17) ** 1.45);
    ring(n, r, 0.176, palette, false);
    if (i < 14 && i % 2 === 0) crest(n, r, i);
    if (hot && i < 15)
      for (const s of sides) {
        spine(
          n,
          [s * r * 0.72, 0, 0.03],
          [s * (r + 0.122), -0.012, -0.022],
          [s * (r + 0.19), -p.y + 0.055, -0.108],
          0.053,
          edge,
          ivory,
        );
      }
    return n;
  });
  const tip = tail[tail.length - 1];
  if (purple) {
    oval(tip, fold, [0, 0, 0.066], [0.165, 0.153, 0.22]);
    spine(tip, [0, 0, 0.15], [0, -0.078, 0.366], [0, -0.337, 0.519], 0.119, 0xd48645, ivory);
    for (const s of sides) rod(tip, edge, [s * 0.098, 0, 0.117], [s * 0.2, 0.022, 0.343], 0.059, 0);
  } else rod(tip, edge, [0, 0, 0.02], [0, 0, 0.33], 0.108, 0.001);
  const torso = Array.from({ length: 9 }, (_, i) => {
    const n = joint(body, "Segment_" + i);
    // Keep the dorsal seam stable as segments rise past vertical.
    n.up.set(0, i >= 5 ? 0.75 : 0, -1);
    const r = thickness * (0.93 + 0.086 * cos(i * 0.82));
    ring(n, r, 0.158, palette, true);
    crest(n, r, i);
    for (const s of sides) {
      if (hot) {
        spine(
          n,
          [s * r * 0.8, -0.077, 0.035],
          [s * (r + 0.161), -0.196, 0.111],
          [s * (r + 0.19), -0.369, -0.04],
          0.074,
          hide,
          ivory,
        );
        rod(n, glow, [s * r * 0.86, 0.114, -0.083], [s * r * 0.82, 0.136, 0.044], 0.034, 0.023, 5);
      } else if (frost && i % 2 === 1) {
        rod(n, edge, [s * r * 0.81, 0.036, -0.012], [s * (r + 0.184), 0.086, -0.145], 0.087, 0, 5);
      }
    }
    return n;
  });

  const mandibles: T.Group[] = [];
  const jaw = hot ? joint(head, "Jaw", [0, -0.075, 0.077]) : null;
  if (!jaw) {
    // A recessed violet gullet or a blue ice funnel, with two rows of hooked teeth.
    oval(head, fold, [0, 0, 0.026], [0.51, 0.51, 0.385]);
    oval(head, black, [0, 0, 0.192], [0.46, 0.46, 0.26]);
    loop(head, gum, [0, 0, 0.373], 0.332, 0.063, [0, 0, 0], 24);
    loop(head, frost ? 0x74cbdc : 0xcf5377, [0, 0, 0.436], 0.211, 0.027, [0, 0, 0], 24);
    for (let i = 0; i < 24; i++) {
      const a = (tau * i) / 24,
        x = cos(a),
        y = sin(a);
      const r = i % 2 ? 0.249 : 0.205;
      rod(head, ivory, [x * 0.351, y * 0.351, 0.391], [x * r, y * r, 0.55], 0.048, 0.002, 6);
      if (i % 2 === 0)
        rod(
          head,
          frost ? edge : 0xef967d,
          [x * 0.213, y * 0.213, 0.439],
          [x * 0.143, y * 0.143, 0.498],
          0.032,
          0,
          5,
        );
    }
    if (frost) {
      for (const s of sides) {
        spine(
          head,
          [s * 0.336, -0.217, 0.058],
          [s * 0.565, -0.349, 0.463],
          [s * 0.304, -0.39, 0.723],
          0.112,
          0x548fc4,
          ivory,
        );
      }
    }
    const count = frost ? 8 : 6;
    for (let i = 0; i < count; i++) {
      const a = (tau * i) / count;
      const socket = joint(head, "Socket_" + i, [0.389 * cos(a), 0.389 * sin(a), 0.176]);
      socket.rotation.z = a;
      const petal = joint(socket, "Mandible_" + i);
      mandibles.push(petal);
      oval(petal, hide, [0.052, 0, 0.053], [0.121, 0.206, 0.241], [0, -0.12, 0]);
      rock(petal, edge, [0.133, 0, 0.092], [0.067, 0.121, 0.196]);
      spine(
        petal,
        [0.074, 0, 0.15],
        [0.061, 0, 0.346],
        [-0.08, 0, 0.503],
        0.093,
        frost ? 0x79d6f6 : 0xd19860,
        ivory,
      );
      if (frost) {
        rock(petal, glow, [0.159, 0, 0.046], [0.044, 0.036, 0.123]);
        spine(
          petal,
          [0.091, 0, 0.022],
          [0.237, 0, -0.053],
          [i % 2 ? 0.391 : 0.548, 0, -0.267],
          0.086,
          edge,
          ivory,
        );
      } else
        for (const s of sides)
          rod(petal, ivory, [0.036, s * 0.091, 0.142], [0.004, s * 0.118, 0.31], 0.037, 0.002);
    }
    joint(mandibles[0], "Contact", [-0.08, 0, 0.503]);
  } else {
    oval(head, hide, [0, 0.128, 0.033], [0.423, 0.29, 0.42]);
    oval(head, fold, [0, 0.048, 0.265], [0.376, 0.147, 0.297]);
    oval(head, hide, [0, 0.128, 0.38], [0.344, 0.134, 0.212]);
    oval(jaw, hide, [0, -0.092, 0.226], [0.349, 0.126, 0.319]);
    oval(jaw, gum, [0, -0.026, 0.233], [0.297, 0.071, 0.28]);
    for (let i = -4; i <= 4; i++) {
      const x = i * 0.067,
        z = 0.558 - x * x * 1.32;
      rod(head, ivory, [x, 0.066, z], [x * 0.96, -0.061 - (i % 2 === 0 ? 0.035 : 0), z + 0.016], 0.037, 0, 6);
      rod(jaw, ivory, [x, -0.042, z - 0.08], [x * 0.92, 0.046, z - 0.058], 0.033, 0, 6);
    }
    for (const s of sides) {
      oval(head, fold, [s * 0.25, 0.228, 0.284], [0.156, 0.093, 0.119]);
      oval(head, glow, [s * 0.26, 0.231, 0.333], [0.113, 0.06, 0.092], [0, s * 0.5, s * 0.39]);
      oval(head, black, [s * 0.271, 0.24, 0.421], [0.014, 0.046, 0.014]);
      oval(head, edge, [s * 0.209, 0.302, 0.276], [0.234, 0.052, 0.098], [0, s * 0.51, s * 0.42]);
      spine(
        head,
        [s * 0.29, 0.123, 0.285],
        [s * 0.374, 0.025, 0.554],
        [s * 0.27, -0.229, 0.626],
        0.104,
        belly,
        ivory,
      );
      for (let i = 0; i < 5; i++) {
        const a = i * 0.46 - 0.49;
        const x = s * cos(a),
          y = sin(a);
        rock(
          head,
          i % 2 ? 0x316998 : hide,
          [x * 0.448, y * 0.462 + 0.069, -0.106],
          [0.19, 0.338, 0.101],
          [0, 0, a * s - PI / 2],
        );
        spine(
          head,
          [x * 0.285, y * 0.28 + 0.062, 0],
          [x * 0.641, y * 0.647 + 0.072, -0.087],
          [x * 0.887, y * 0.851 + 0.072, -0.294],
          0.077,
          edge,
          ivory,
        );
      }
      spine(
        head,
        [s * 0.187, 0.217, 0.048],
        [s * 0.248, 0.514, -0.073],
        [s * 0.234, 0.657, -0.318],
        0.104,
        0xda4524,
        glow,
      );
    }
    joint(head, "Contact", [0.27, -0.229, 0.626]);
  }
  finish();
  optimizeBipedGeometry(root);
  const v = new T.Vector3();
  function pose(name: string, t: number) {
    const walk = name === "Walk",
      idle = name === "Idle";
    const ease = (a: number, b: number) => T.MathUtils.smoothstep(t, a, b);
    const pulse = (a: number, b: number, c: number) => ease(a, b) * (1 - ease(b, c));
    const load = name === "Attack" ? pulse(0, 0.28, 0.5) : 0;
    const bite = name === "Attack" ? pulse(0.29, 0.5, 0.91) : 0;
    const hurt = name === "Hit" ? pulse(0, 0.27, 1) : 0;
    const fall = name === "Death" ? ease(0.1, 0.87) : 0;
    const phase = tau * t,
      wave = (p: number) => (idle ? 0.029 : walk ? 0.095 : 0) * sin(phase - p);
    body.position.y = 0;
    tail.forEach((n, i) => {
      const p = trail[i];
      n.position.copy(p);
      if (i < 14 && !purple) n.position.y = thickness * (0.93 - 0.62 * (i / 17) ** 1.45) - 0.036;

      n.position.x += wave(i * 0.7) * 0.62;
      n.position.z += wave(i * 0.7 + 0.9) * 0.58;
      if (purple && i >= 15) {
        const u = (i - 14) / 3;
        n.position.y += u * (wave(2) + 0.082 * load - 0.208 * bite - 0.84 * fall);
        n.position.z += u * (0.313 * bite - 0.108 * load + 0.166 * fall);
      }
    });
    tail.forEach((n, i) => {
      v.subVectors(tail[Math.min(i + 1, 17)].position, tail[Math.max(0, i - 1)].position);
      n.lookAt(v.add(n.position));
      if (purple && i === 17) n.rotation.set(-0.17 + 0.51 * bite + 0.35 * fall, -0.26, 0.05);
    });
    const pts = Array.from({ length: 10 }, (_, i) => {
      const u = i / 9;
      const x =
        (frost ? -0.325 * sin(PI * u) * (1 - fall) : 0) +
        wave(-i * 0.42) +
        0.207 * hurt * u -
        0.64 * fall * u * u;
      const y = 0.293 + 1.81 * sin(u * 1.395) + u * (0.122 * load - 0.558 * bite - 0.214 * hurt);
      const z =
        -0.167 - 0.307 * sin(u * PI) + 0.61 * u ** 4 + u * (1.049 * bite - 0.37 * load - 0.311 * hurt);
      return new T.Vector3(
        x,
        T.MathUtils.lerp(y, 0.326 + 0.26 * sin(u * PI), fall),
        T.MathUtils.lerp(z, -0.5 + 0.99 * u - 0.355 * sin(u * tau), fall),
      );
    });
    torso.forEach((n, i) => {
      n.position.lerpVectors(pts[i], pts[i + 1], 0.5);
      n.lookAt(pts[i + 1]);
      n.scale.z = pts[i].distanceTo(pts[i + 1]) / 0.265;
    });
    head.position.copy(pts[9]);
    head.rotation.set(
      -0.08 - 0.328 * load + 0.255 * bite - 0.28 * hurt + 0.18 * fall,
      wave(-3) + 0.34 * hurt - 0.46 * fall,
      0.17 * hurt - 0.91 * fall,
    );
    if (jaw) jaw.rotation.x = 0.27 + wave(1) + 0.52 * load - 0.235 * bite + 0.24 * fall;
    for (const n of mandibles) n.rotation.y = 0.025 + wave(1) + 0.421 * load - 0.283 * bite + 0.15 * fall;
    root.updateMatrixWorld(true);
    body.position.y = -new T.Box3().setFromObject(root, true).min.y;
  }
  const clips = bakeUndeadClips(
    root,
    pose,
    { Idle: 2.7, Walk: 1.44, Attack: cue * 0.002, Hit: 0.52, Death: 1.4 },
    true,
  );
  return { root, clips };
}
