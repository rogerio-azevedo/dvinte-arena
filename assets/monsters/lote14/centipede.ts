import * as T from "three";
import { sculpt, joint } from "../forja/sculpt";
import { optimizeBipedGeometry } from "../lote11/biped";

const SIDES = [-1, 1] as const;
const { sin, cos, PI } = Math;
const smooth = (v: number) => T.MathUtils.smoothstep(v, 0, 1);

export interface CentipedeConfig {
  id: string;
  scale: number;
  chitin: number;
  plate: number;
  legs: number;
  eye: number;
}

export function buildAndAnimateCentipede(cfg: CentipedeConfig, impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const sc = cfg.scale;
  const eyeCol = lit(cfg.eye);

  const root = new T.Group();
  root.name = "Root";

  const bodyY = 0.24 * sc;
  const body = joint(root, "Body", [0, bodyY, 0.26 * sc]);

  // Head + venomous mandibles + sweeping antennae
  const head = joint(body, "Head", [0, 0.2 * sc, 0.24 * sc]);
  rock(head, cfg.chitin, [0, 0.04 * sc, 0.06 * sc], [0.16 * sc, 0.12 * sc, 0.16 * sc], [0, 0, 0], true);
  rock(head, cfg.plate, [0, 0.1 * sc, 0.04 * sc], [0.14 * sc, 0.05 * sc, 0.12 * sc], [0, 0, 0], true);
  for (const s of SIDES) {
    rock(head, eyeCol, [s * 0.1 * sc, 0.06 * sc, 0.14 * sc], [0.028 * sc, 0.024 * sc, 0.022 * sc], [0, 0, 0], true);
    rod(head, cfg.legs, [s * 0.07 * sc, -0.02 * sc, 0.15 * sc], [s * 0.03 * sc, -0.08 * sc, 0.34 * sc], 0.028 * sc, 0.006 * sc, 5);
    rod(head, cfg.plate, [s * 0.06 * sc, 0.08 * sc, 0.14 * sc], [s * 0.22 * sc, 0.22 * sc, 0.36 * sc], 0.016 * sc, 0.005 * sc, 4);
  }

  // Front raised thorax segment
  rock(body, cfg.chitin, [0, 0.08 * sc, 0.06 * sc], [0.19 * sc, 0.14 * sc, 0.2 * sc], [-0.35, 0, 0], true);
  rock(body, cfg.plate, [0, 0.16 * sc, 0.06 * sc], [0.16 * sc, 0.05 * sc, 0.14 * sc], [-0.35, 0, 0], true);

  const segs: T.Group[] = [];
  const legPairs: { idx: number; side: -1 | 1; hip: T.Group }[] = [];

  let parent = body;
  for (let i = 0; i < 6; i++) {
    const seg = joint(parent, `Seg${i}`, i === 0 ? [0, -0.04 * sc, -0.14 * sc] : [0, 0, -0.26 * sc]);
    const w = (0.19 - i * 0.012) * sc;
    const h = (0.12 - i * 0.008) * sc;
    rock(seg, cfg.chitin, [0, 0, -0.1 * sc], [w, h, 0.16 * sc], [0, 0, 0], true);
    rock(seg, cfg.plate, [0, h * 0.72, -0.1 * sc], [w * 0.92, h * 0.45, 0.11 * sc], [0, 0, 0], true);

    for (const s of SIDES) {
      const hip = joint(seg, `Leg${i}${s > 0 ? "L" : "R"}`, [s * w * 0.85, -h * 0.2, -0.1 * sc]);
      rod(hip, cfg.legs, [0, 0, 0], [s * 0.18 * sc, 0.06 * sc, 0], 0.022 * sc, 0.016 * sc, 4);
      rod(hip, cfg.legs, [s * 0.18 * sc, 0.06 * sc, 0], [s * 0.28 * sc, -0.2 * sc, 0], 0.016 * sc, 0.007 * sc, 4);
      legPairs.push({ idx: i, side: s, hip });
    }
    if (i === 5) {
      for (const s of SIDES) {
        rod(seg, cfg.plate, [s * 0.05 * sc, 0, -0.24 * sc], [s * 0.16 * sc, 0.04 * sc, -0.44 * sc], 0.022 * sc, 0.006 * sc, 4);
      }
    }
    segs.push(seg);
    parent = seg;
  }

  finish();
  optimizeBipedGeometry(root);

  function pose(name: string, t: number) {
    const idle = name === "Idle";
    const walk = name === "Walk";
    const attack = name === "Attack";
    const hit = name === "Hit";
    const death = name === "Death";

    const u = idle || walk ? t * 2 * PI : 0;
    const bell = (a: number, b: number, c: number) =>
      smooth((t - a) / (b - a)) * smooth((c - t) / (c - b));
    const load = attack ? bell(0, 0.24, 0.45) : 0;
    const strike = attack ? bell(0.24, 0.5, 0.84) : 0;
    const flinch = hit ? bell(0, 0.28, 1.0) : 0;
    const fall = death ? smooth((t - 0.12) / 0.76) : 0;

    // Rearing front torso in Idle/Attack, flat collapsed in Death!
    body.position.set(
      walk ? 0.08 * sin(u) * sc : 0,
      bodyY + (0.28 * sc * (1 - fall)) + 0.14 * sc * load - 0.06 * sc * strike - 0.06 * sc * flinch,
      (0.42 * strike - 0.14 * load - 0.12 * flinch) * sc,
    );
    body.rotation.set(
      (-0.62 * (1 - fall)) - 0.26 * load + 0.52 * strike - 0.18 * flinch,
      walk ? 0.14 * cos(u) : 0,
      flinch * 0.16 + 0.18 * fall,
    );
    body.scale.set(1 + fall * 0.12, 1 - fall * 0.48, 1);
    head.rotation.set(0.38 * (1 - fall) - 0.16 * load + 0.28 * strike, 0.1 * sin(u) * (1 - fall), 0);

    for (let i = 0; i < segs.length; i++) {
      const pitchBase = i === 0 ? 0.46 : i === 1 ? 0.18 : 0;
      const yaw = (walk ? 0.26 : 0.1) * sin(u - i * 0.85) * (1 - fall);
      segs[i].rotation.set(pitchBase * (1 - fall) + (i === 0 ? -0.3 * strike : 0), yaw, 0);
    }

    for (const lp of legPairs) {
      const ph = u * (walk ? 2 : 1) + lp.idx * 0.9 + (lp.side > 0 ? PI : 0);
      lp.hip.rotation.set(0, (walk ? 0.28 : 0.06) * cos(ph) * (1 - fall), lp.side * ((walk ? 0.2 * sin(ph) : 0.04 * sin(ph)) * (1 - fall) + 0.48 * fall));
    }

    root.updateMatrixWorld(true);
    const frameBox = new T.Box3().setFromObject(root, true);
    if (Number.isFinite(frameBox.min.y)) {
      const shiftY = -frameBox.min.y;
      for (const child of root.children) child.position.y += shiftY;
    }
  }

  pose("Idle", 0);
  const lengths: Record<string, number> = {
    Idle: 2.6,
    Walk: 1.12,
    Attack: impactCueMs * 0.002,
    Hit: 0.52,
    Death: 1.4,
  };

  const clips: T.AnimationClip[] = [];
  for (const [name, duration] of Object.entries(lengths)) {
    const times: number[] = [];
    const tracks: T.KeyframeTrack[] = [];
    const nodes: T.Group[] = [];
    root.traverse((n) => {
      if (n instanceof T.Group && n !== root) nodes.push(n);
    });
    const frames = Math.max(16, Math.ceil(duration * 16));
    const data = new Map<string, number[]>();
    for (let i = 0; i <= frames; i++) {
      times.push((duration * i) / frames);
      pose(name, i / frames);
      for (const n of nodes) {
        for (const k of ["position", "quaternion", "scale"] as const) {
          const key = `${n.name}.${k}`;
          if (!data.has(key)) data.set(key, []);
          data.get(key)!.push(...n[k].toArray());
        }
      }
    }
    pose("Idle", 0);
    for (const [key, values] of data) {
      const q = key.endsWith(".quaternion");
      const width = q ? 4 : 3;
      if (values.every((x, i) => Math.abs(x - values[i % width]) < 1e-5)) {
        const [node, prop] = key.split(".");
        const base = root.getObjectByName(node)![prop as "scale" | "quaternion" | "position"].toArray();
        if (base.every((v, i) => Math.abs(v - values[i]) < 1e-5)) continue;
        tracks.push(q ? new T.QuaternionKeyframeTrack(key, [0], values.slice(0, 4)) : new T.VectorKeyframeTrack(key, [0], values.slice(0, 3)));
      } else {
        tracks.push(q ? new T.QuaternionKeyframeTrack(key, times, values) : new T.VectorKeyframeTrack(key, times, values));
      }
    }
    clips.push(new T.AnimationClip(name, duration, tracks).optimize());
  }
  return { root, clips };
}
