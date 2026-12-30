import * as T from "three";
import { sculpt, joint, type Point } from "../forja/sculpt";
import { optimizeBipedGeometry } from "../lote11/biped";
import { bakeUndeadClips } from "../lote17/undead";

const SIDES = [-1, 1] as const;
const { sin, PI } = Math;
const smooth = (v: number) => T.MathUtils.smoothstep(v, 0, 1);
const bell = (t: number, a: number, b: number, c: number) =>
  smooth((t - a) / (b - a)) * smooth((c - t) / (c - b));

function groundRoot(root: T.Group) {
  root.updateMatrixWorld(true);
  const box = new T.Box3().setFromObject(root, true);
  if (Number.isFinite(box.min.y)) for (const c of root.children) c.position.y -= box.min.y;
}

export interface ArrowhawkConfig {
  scale: number;
  bodyCol: number;
  wingCol: number;
  trimCol: number;
  crestSize: number;
}

export function buildArrowhawk(impactCueMs: number, cfg: ArrowhawkConfig) {
  const { rock, rod, lit, finish } = sculpt();
  const { scale: sc, bodyCol: blue, wingCol: sky, trimCol: trim, crestSize } = cfg;
  const chick = crestSize < 1,
    elder = crestSize > 1.2;
  const ink = 0x101935,
    ivory = 0xe9fbfc,
    cobalt = elder ? 0x26255c : 0x173765,
    gold = 0xffbf45;
  const flash = lit(0x70faff),
    iris = lit(0xffed67);
  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body");
  body.scale.setScalar(sc);
  const head = joint(body, "Head", [0, 0.038, 0.202]);
  head.scale.setScalar(chick ? 1.13 : 1);
  const jaw = joint(head, "Jaw", [0, -0.035, 0.117]);
  const tail = joint(body, "Tail", [0, 0, -0.19]);
  const spark = joint(head, "ElectricityRay", [0, 0.006, 0.223]);
  joint(head, "Spell_Origin", [0, 0.006, 0.223]);
  rock(body, blue, [0, 0, 0], [0.146, 0.147, 0.283], [0, 0, 0], true);
  rock(body, sky, [0, -0.053, 0.093], [0.137, 0.122, 0.168], [0, 0, 0], true);
  rock(body, ivory, [0, -0.063, 0.137], [0.119, 0.112, 0.123]);
  rock(head, chick ? sky : ivory, [0, 0.01, 0.046], [0.135, 0.132, 0.15], [0, 0, 0], true);
  rock(head, blue, [0, 0.071, 0.026], [0.131, 0.098, 0.143]);
  // Curved upper mandible and mobile lower bill.
  rod(head, gold, [0, 0.029, 0.138], [0, 0.008, 0.22], 0.069, 0.037);
  rod(head, 0xf39025, [0, 0.01, 0.219], [0, -0.055, 0.226], 0.038, 0.009);
  rod(jaw, 0xd0771e, [0, 0, 0], [0, -0.012, 0.092], 0.047, 0.012);
  for (const s of SIDES) {
    rock(head, ink, [s * 0.085, 0.028, 0.133], [0.057, 0.043, 0.066], [0, s * 0.42, 0]);
    rock(head, iris, [s * 0.102, 0.031, 0.154], [0.033, 0.029, 0.036]);
    rock(head, ink, [s * 0.113, 0.032, 0.169], [0.016, 0.022, 0.022]);
    rock(head, ivory, [s * 0.116, 0.045, 0.183], [0.007, 0.007, 0.007]);
    rod(head, trim, [s * 0.039, 0.05, 0.197], [s * 0.141, 0.094, 0.071], 0.017, 0.031);
    for (let i = 0; i < (elder ? 5 : 3); i++) {
      const p: Point = [s * (0.086 + 0.006 * i), 0.06 - i * 0.034, 0.088];
      rod(head, i % 2 ? sky : blue, p, [s * 0.158, 0.108 - i * 0.059, -0.097], 0.042, 0.001, 6);
    }
    for (let i = 0; i < 4; i++)
      rock(
        body,
        i === 0 ? trim : blue,
        [s * (0.032 + i * 0.023), -0.165 + 0.011 * i, 0.09 + i * 0.018],
        [0.031, 0.018, 0.063],
        [0.32, -s * 0.29, 0],
      );
  }
  const crown = chick ? 1 : elder ? 7 : 3;
  for (let i = 0; i < crown; i++) {
    const x = i - (crown - 1) / 2;
    const tip: Point = [
      x * 0.065,
      0.14 + crestSize * 0.121 - Math.abs(x) * 0.032,
      -0.163 - 0.088 * crestSize,
    ];
    rod(head, i % 2 ? blue : trim, [x * 0.027, 0.12, 0.055], tip, 0.039, 0.002, 6);
    rod(head, i % 2 ? sky : flash, [x * 0.027, 0.15, 0.055], tip, 0.011, 0.001, 5);
  }
  // Overlapping vanes with a raised shaft and contrasting terminal bands.
  function feathers(group: T.Group, s: number, up: number) {
    const vertices: number[] = [],
      colors: number[] = [];
    function face(a: Point, b: Point, c: Point, tint: number) {
      const col = new T.Color(tint).toArray();
      vertices.push(...a, ...b, ...c);
      colors.push(...col, ...col, ...col);
    }
    const count = chick ? 6 : elder ? 10 : 8;
    for (let row = 0; row < 2; row++) {
      for (let i = 0; i < count; i++) {
        const f = i / (count - 1);
        const x = 0.015 + 0.258 * f;
        const length = (row ? 0.56 : 1) * (0.17 + 0.18 * sin(f * PI * 0.76) + 0.046 * f);
        const width = ((row ? 0.058 : 0.068) * 8) / count;
        const sweep = (chick ? 0.42 : elder ? 0.72 : 0.63) * f * f;
        const point = (t: number, edge: number): Point => [
          s * (x + length * t * sweep + edge * width * (1 - 0.65 * t)),
          up *
            (0.055 * sin(f * PI) +
              0.021 * row -
              0.013 * t +
              0.019 * (1 - Math.abs(edge)) +
              0.034 * t * t * f),
          0.066 - 0.039 * f - length * t * (1 - 0.17 * f) + edge * width * 0.24,
        ];
        const cuts = [0, 0.55, 0.69, 1];
        for (let j = 0; j < 3; j++) {
          const a = cuts[j],
            b = cuts[j + 1];
          for (const edge of SIDES) {
            const A = point(a, 0),
              B = point(a, edge),
              C = point(b, j === 2 ? 0 : edge),
              D = point(b, 0);
            const color = row
              ? j === 2
                ? sky
                : blue
              : j === 1
                ? elder
                  ? trim
                  : ivory
                : j === 2
                  ? cobalt
                  : i % 2
                    ? sky
                    : blue;
            face(A, B, C, color);
            if (j < 2) face(A, C, D, color);
          }
        }
      }
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
    geo.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    group.add(
      new T.Mesh(
        geo,
        new T.MeshStandardMaterial({ vertexColors: true, flatShading: true, side: T.DoubleSide }),
      ),
    );
  }
  const wings = SIDES.flatMap((s) =>
    SIDES.map((up) => {
      const name = (up > 0 ? "Upper" : "Lower") + "Wing" + (s < 0 ? "R" : "L");
      const w = joint(body, name, [s * 0.088, up * 0.077, up * 0.057]);
      const fan = joint(w, name + "Fan", [s * 0.155, 0, 0]);
      if (up < 0) w.scale.setScalar(0.87);
      rock(w, blue, [s * 0.094, 0, -0.052], [0.163, 0.059, 0.126]);
      rod(w, trim, [0, 0, 0.036], [s * 0.21, 0, 0.048], 0.034, 0.023);
      rod(fan, sky, [0, 0, 0.03], [s * 0.29, 0, 0.014], 0.043, 0.017);
      for (let i = 0; i < 5; i++)
        rock(
          fan,
          i === 4 ? trim : blue,
          [s * (0.028 + i * 0.05), up * 0.035, -0.021],
          [0.054, 0.034, 0.084],
          [0, -s * 0.26, 0],
        );
      feathers(fan, s, up);
      return { w, fan, s, up };
    }),
  );
  const tailLen = chick ? 0.178 : elder ? 0.301 : 0.253;
  for (let i = -2; i <= 2; i++) {
    const z = -tailLen * (1 - 0.18 * Math.abs(i));
    rod(tail, i === 0 ? trim : blue, [0, 0, 0], [i * 0.066, 0, z], 0.063, 0.018, 6);
    rod(tail, i === 0 ? flash : sky, [i * 0.066, 0, z], [i * 0.078, 0, z - 0.061], 0.023, 0.001, 5);
  }
  rock(spark, flash, [0, 0, 0], [0.044, 0.044, 0.044]);
  for (const s of SIDES) {
    let p: Point = [0, 0, 0];
    for (let i = 1; i <= 5; i++) {
      const q: Point = [s * (i % 2 ? 0.038 : 0.009), s * 0.032 * sin(i * 2), i * 0.081];
      rod(spark, flash, p, q, 0.013, 0.008, 5);
      p = q;
    }
  }
  finish();
  optimizeBipedGeometry(root);
  function pose(name: string, t: number) {
    const walk = name === "Walk",
      attack = name === "Attack";
    const phase = t * 2 * PI;
    const wave = name === "Idle" ? phase * (chick ? 4 : 3) : walk ? phase * 2 : 0;
    const charge = attack ? bell(t, 0, 0.26, 0.5) : 0;
    const strike = attack ? bell(t, 0.29, 0.5, 0.8) : 0;
    const hurt = name === "Hit" ? bell(t, 0, 0.29, 1) : 0;
    const fall = name === "Death" ? smooth(t / 0.88) : 0;
    body.position.set(0, 0, sc * (0.15 * strike - 0.09 * charge - 0.108 * hurt));
    body.rotation.set(
      (walk ? 0.1 : 0) - 0.16 * charge + 0.2 * hurt + 0.22 * fall,
      0,
      0.07 * sin(phase) * (walk ? 1 : 0) + 0.33 * hurt + 0.13 * fall,
    );
    head.rotation.set(
      0.08 * charge - 0.12 * strike + 0.46 * fall,
      name === "Idle" ? 0.14 * sin(phase) : 0,
      0,
    );
    jaw.rotation.x = 0.18 * charge + 0.53 * strike + 0.3 * hurt;
    tail.rotation.set(0.14 * sin(wave) + 0.46 * strike, 0.15 * sin(phase), 0);
    spark.scale.setScalar(0.001 + 0.21 * charge + strike * 1.35);
    for (const { s, w, fan, up } of wings) {
      const beat = sin(wave) * (0.125 + (walk ? 0.06 : 0));
      const elevation = 1.11 + beat + 0.16 * charge - 0.26 * strike - 0.42 * hurt;
      w.rotation.order = "ZXY";
      w.rotation.set(-up * 0.08, s * (0.16 + 0.24 * fall), s * up * elevation * (1 - fall));
      fan.rotation.set(
        0,
        s * (0.098 + 0.39 * fall),
        s * up * (0.12 * sin(wave - 0.5) + 0.09 * charge - 0.14 * strike - 0.105) * (1 - fall),
      );
    }
    groundRoot(root);
  }
  return {
    root,
    clips: bakeUndeadClips(
      root,
      pose,
      { Idle: 2, Walk: 0.92, Attack: impactCueMs * 0.002, Hit: 0.54, Death: 1.05 },
      true,
    ),
  };
}
