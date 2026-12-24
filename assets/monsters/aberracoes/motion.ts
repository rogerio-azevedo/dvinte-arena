import * as T from "three";
import type { MonsterToken } from "../../../lib/minis/monster-tokens";
import type { Rig } from "./build";
import { vec as v } from "../forja/sculpt";
const { PI, cos, sin } = Math;
const Y = v([0, 1, 0]),
  Z = v([0, 0, 1]);
const ease = (x: number) => T.MathUtils.smoothstep(x, 0, 1);
function segment(link: T.Group, a: T.Vector3, b: T.Vector3) {
  const dir = b.clone().sub(a);
  link.position.copy(a);
  link.scale.y = dir.length();
  link.quaternion.setFromUnitVectors(Y, dir.normalize());
}
function chain(links: T.Group[], points: T.Vector3[]) {
  const path = new T.CatmullRomCurve3(points);
  let a = points[0];
  for (const [i, g] of links.entries()) {
    const b = path.getPoint((i + 1) / links.length);
    segment(g, a, b);
    a = b;
  }
}
export function animate(rig: Rig, token: MonsterToken) {
  const {
    root,
    body,
    fish,
    crab,
    muck,
    stone,
    limbs,
    legs,
    stalk,
    jaw,
    tail,
    fins,
  } = rig;
  const variants = ["Attack", ...(token.attackClips.meleeVariants ?? [])];
  const baseY = fish ? 0.638 : crab ? 0.686 : stone ? 0.738 : 0.782;
  function pose(clip: string, t: number) {
    const rest = clip === "Idle",
      walk = clip === "Walk",
      u = rest || walk ? 2 * PI * t : 0;
    const which = variants.indexOf(clip),
      bite = clip === "Otyugh_Bite" || clip === "Inspect_Bite",
      inspect = clip === "Inspect_Strands";
    const attacking = which >= 0 || bite || inspect;
    const pulse = (a: number, b: number, c: number) =>
      ease((t - a) / (b - a)) * ease((c - t) / (c - b));
    const pull = attacking ? pulse(0, 0.226, 0.461) : 0;
    const thrust = attacking ? pulse(0.237, 0.5, 0.836) : 0;
    const open = attacking ? pulse(0.077, 0.342, 0.517) : 0;
    const recoil = clip === "Hit" ? pulse(0, 0.31, 0.986) : 0;
    const fallen = clip === "Death" ? ease((t - 0.11) / 0.759) : 0;
    const sway = sin(u),
      swim = 1 - cos(u);
    const bob = fish
      ? swim * (walk ? 0.128 : 0.059)
      : stone
        ? walk
          ? 0.047 * swim
          : 0
        : walk
          ? 0.039 * sin((crab ? 2 : 3) * u)
          : 0.014 * sway;
    const lean = which < 0 || stone ? 0 : limbs[which].s;
    body.position.set(
      (walk ? 0.057 : 0) * sway,
      baseY +
        bob -
        (crab ? 0.31 : muck ? 0.232 : fish ? 0.367 : 0) * fallen -
        0.077 * pull -
        0.037 * recoil,
      -(fish ? 0.077 : 0.14) * pull -
        0.121 * recoil +
        thrust *
          (bite ? (muck ? 1.368 : 0.974) : stone ? 0.218 : crab ? 0.23 : 0.172),
    );
    body.rotation.set(
      (fish ? 0.039 : 0.019) * sway -
        0.124 * pull +
        0.046 * thrust -
        0.166 * recoil +
        (stone ? 1.457 : crab ? 0.197 : fish ? 0.018 : 0.195) * fallen,
      lean * (0.128 * pull - 0.118 * thrust) + 0.031 * sway,
      (stone ? 0.043 : 0.184) * recoil +
        (walk ? 0.053 : 0.015) * sway +
        fallen * (fish ? 0.412 : stone ? 0.071 : crab ? 0.097 : 0.221),
    );
    if (fish) body.scale.y = 1 - 0.224 * fallen;
    if (crab)
      for (const side of [-1, 1]) {
        const antenna = body.getObjectByName("Antenna" + side)!;
        antenna.rotation.set(
          0.072 * sin(u + side) + 0.181 * recoil,
          0,
          -side * 0.912 * fallen,
        );
      }
    jaw.rotation.x = crab
      ? 0.126 * sway - 0.3 * thrust
      : 0.038 +
        0.052 * swim +
        0.183 * recoil +
        open * (bite ? 0.829 : 0.138) +
        0.186 * fallen;
    if (muck) {
      stalk.rotation.set(
        0.129 * sway -
          0.226 * pull +
          0.234 * thrust -
          0.241 * recoil +
          fallen * 1.47,
        0.224 * sway,
        0.123 * cos(u) + fallen * 0.44,
      );
    }
    if (fish) {
      for (const [j, n] of tail.entries()) {
        n.rotation.set(
          0.057 * sin(u - j * 0.75) - 0.021 * fallen,
          (walk ? 0.177 : 0.079) * sin(u - j * 0.677) + 0.14 * fallen + 0.185,
          0.031 * sin(u + j),
        );
      }
      for (const [j, n] of fins.entries())
        n.rotation.z =
          (j ? 1 : -1) *
          (0.171 +
            (walk ? 0.382 : 0.113) * sin(2 * u) +
            0.309 * pull -
            0.34 * thrust -
            0.312 * fallen);
    }
    if (crab)
      for (const [j, n] of jaw.children.entries())
        if (n.name.startsWith("Whisker")) {
          n.rotation.set(0.201 * sin(u + j), 0, 0.135 * sin(2 * u + j));
        }
    for (const [i, { links, tip, pincer, s, rank }] of limbs.entries()) {
      const active = !stone && i === which;
      const hit = active ? thrust : 0,
        ready = active ? pull : 0;
      const wave = sin(u + i * 1.875),
        bend = cos(u + i * 1.875);
      let end: T.Vector3, dir: T.Vector3;
      if (crab) {
        const shoulder = v([s * 0.357, 0.118, 0.163]);
        const elbow = v([
          s * (0.793 + 0.082 * ready),
          -0.048 + 0.071 * wave + 0.174 * ready - 0.13 * fallen,
          0.253 + 0.164 * hit - 0.219 * ready,
        ]);
        end = v([
          s * (0.723 + 0.048 * bend - 0.512 * hit + 0.161 * ready),
          0.061 + 0.075 * wave + 0.194 * ready - 0.1 * hit + 0.166 * recoil,
          0.717 + 0.046 * wave + 0.68 * hit - 0.209 * ready,
        ]);
        end.lerp(v([s * 0.785, 0.105, 0.74]), fallen);
        segment(links[0], shoulder, elbow);
        segment(links[1], elbow, end);
        dir = v([
          s * (0.224 + 0.27 * ready - 0.358 * hit),
          0.148 + 0.074 * wave - 0.193 * hit + 0.055 * fallen,
          1,
        ]);
        pincer.rotation.y =
          -s *
          (0.554 +
            0.034 * wave +
            open * (active ? 0.647 : 0.028) -
            0.53 * hit +
            0.313 * fallen);
        tip.quaternion.setFromUnitVectors(Z, dir.normalize());
        tip.rotateZ(
          s *
            (0.474 +
              0.076 * wave +
              hit * (s === 1 ? 0.613 : -0.646) +
              0.369 * ready),
        );
      } else if (muck) {
        const anchor = v([s * 0.486, 0.15, -0.071]);
        const elbow = v([
          s * (0.866 + 0.141 * ready),
          0.472 + 0.088 * bend - 0.345 * hit,
          -0.026 + 0.035 * wave + 0.465 * hit,
        ]);
        const crest = v([
          s * (0.862 + 0.037 * wave),
          0.819 + 0.051 * bend - 0.602 * hit,
          0.332 + 0.561 * hit,
        ]);
        end = v([
          s * (0.619 + 0.071 * wave - 0.52 * hit),
          0.629 + 0.076 * bend + 0.196 * ready - 0.729 * hit,
          0.592 + 0.131 * wave - 0.364 * ready + 1.362 * hit,
        ]);
        if (bite) {
          end.z -= 0.67 * thrust;
          crest.z -= 0.49 * thrust;
          end.x += s * 0.16 * thrust;
        }
        const points = [anchor, elbow, crest, end];
        [
          anchor,
          v([s * 0.788, -0.12, -0.104]),
          v([s * 0.861, -0.263, 0.44]),
          v([s * 0.727, -0.119, 0.828]),
        ].forEach((p, j) => points[j].lerp(p, fallen));
        chain(links, points);
        dir = v([
          -s * 0.199,
          -0.379 + 0.48 * ready + 0.246 * hit + 0.654 * fallen,
          1,
        ]);
        tip.quaternion.setFromUnitVectors(Z, dir.normalize());
      } else if (fish) {
        const anchor = v([s * 0.431, rank ? -0.193 : 0.12, 0.477]);
        const elbow = v([
          s * (0.829 + 0.048 * bend + 0.152 * ready),
          rank ? -0.441 : 0.178,
          0.597 + 0.07 * wave,
        ]);
        const crest = v([
          s * (1.002 + 0.084 * wave - 0.202 * hit),
          rank ? -0.471 : 0.358 + 0.122 * bend,
          0.981 - 0.29 * ready + 0.213 * hit,
        ]);
        end = v([
          s * (0.803 + 0.112 * bend),
          rank ? -0.572 + 0.026 * wave : 0.175 + 0.089 * wave,
          1.152 + 0.093 * bend,
        ]);
        end.lerp(v([s * 0.091, -0.127, 1.971]), hit);
        end.z -= 0.376 * ready;
        elbow.y += 0.145 * ready;
        crest.y -= 0.244 * hit;
        const points = [anchor, elbow, crest, end];
        [
          anchor,
          v([s * 0.573, 0.023, 0.781]),
          v([s * 0.744, 0.184, 1.168]),
          v([s * 0.591, 0.034, 1.423 + rank * 0.183]),
        ].forEach((p, j) => points[j].lerp(p, fallen));
        chain(links, points);
        dir = v([
          -s * 0.454 * (1 - hit),
          rank ? 0.204 : -0.531 + 0.496 * hit,
          1,
        ]);
        tip.quaternion.setFromUnitVectors(Z, dir.normalize());
      } else {
        // The six strands unfurl only in the explicitly labelled inspection take.
        const stretch = inspect ? thrust : 0;
        const anchor = v([s * 0.331, 0.272 - rank * 0.266, 0.097]);
        const elbow = v([
          s * (0.698 + 0.039 * bend),
          0.341 - rank * 0.322 + 0.036 * wave,
          0.038,
        ]);
        const crest = v([
          s * (0.986 + 0.094 * wave),
          0.648 - rank * 0.466 + 0.071 * bend,
          0.166 + 0.031 * wave,
        ]);
        end = v([
          s * (0.828 + 0.063 * wave),
          0.831 - 0.619 * rank + 0.047 * wave,
          0.364 + 0.049 * bend,
        ]);
        const points = [anchor, elbow, crest, end];
        const extension = [
          anchor,
          v([s * 0.666, 0.392 - 0.337 * rank, 0.539]),
          v([s * 0.541, 0.303 - 0.261 * rank, 1.032]),
          v([
            s * (0.346 + 0.088 * rank),
            0.291 - rank * 0.262,
            1.719 - 0.137 * rank,
          ]),
        ];
        for (let j = 1; j < 4; j++) {
          points[j].lerp(extension[j], stretch);
          points[j].lerp(
            anchor,
            0.163 * pull + 0.213 * fallen + 0.096 * recoil,
          );
          points[j].z -= 0.403 * fallen;
          if (walk) points[j].y += 0.091 * sin(u + s + rank) * (j / 3);
        }
        chain(links, points);
        dir = end.clone().sub(crest);
        tip.quaternion.setFromUnitVectors(Z, dir.normalize());
      }
      tip.position.copy(end);
    }
    body.updateMatrixWorld(true);
    const floor = new T.Box3().setFromObject(body, true).min.y;
    // Hold the Roper's foot on the floor while its shell pivots.
    if (stone) {
      body.position.y -= floor;
      body.position.z += walk ? 0.068 * sin(2 * u) : 0;
    } else body.position.y += Math.max(0, 0.012 - floor);
    body.updateMatrix();
    for (const { a, b, s, rear, upper, lower, foot } of legs) {
      const base = v(a).applyMatrix4(body.matrix),
        toe = v(b);
      if (walk) {
        const phase =
          u +
          (crab
            ? (s === 1 ? PI : 0) + (rear ? PI : 0)
            : rear
              ? (4 * PI) / 3
              : s === 1
                ? (2 * PI) / 3
                : 0);
        toe.y += 0.146 * Math.max(0, sin(phase));
        toe.z -= 0.186 * cos(phase);
      }
      toe.x += s * fallen * (muck && rear ? 0 : 0.152);
      toe.z += (rear ? -0.107 : 0.201) * fallen + (rear ? 0 : 0.156 * thrust);
      if (muck && bite) {
        // A short bound plants the forefeet just before the bite.
        toe.z += (rear ? 0.725 : 1.086) * thrust;
        toe.y += 0.156 * (open + pulse(0.53, 0.671, 0.82));
      }
      const knee = base.clone().lerp(toe, 0.52);
      knee.x += s * (crab ? 0.222 : rear ? 0 : 0.094);
      knee.z += rear ? -0.123 : 0.083;
      knee.y += crab ? 0.337 : 0.074;
      segment(upper, base, knee);
      segment(lower, knee, toe);
      foot.position.copy(toe);
      foot.rotation.y = s * 0.092;
    }
  }
  pose("Idle", 0);
  const clips: T.AnimationClip[] = [];
  const lengths: Record<string, number> = {
    Idle: 2.84,
    Walk: fish ? 1.568 : stone ? 2.17 : muck ? 1.427 : 1.126,
    Attack: token.impactCueMs! * 0.002,
    Hit: 0.52,
    Death: 1.437,
  };
  for (const key of variants.slice(1)) lengths[key] = lengths.Attack;
  if (muck) lengths.Otyugh_Bite = lengths.Attack;
  if (stone) {
    lengths.Inspect_Bite = lengths.Attack;
    lengths.Inspect_Strands = 1.58;
  }
  for (const [name, duration] of Object.entries(lengths)) {
    const times: number[] = [],
      tracks: T.KeyframeTrack[] = [];
    const nodes: T.Group[] = [];
    root.traverse((n) => {
      if (n instanceof T.Group && n !== root) nodes.push(n);
    });
    const frames = Math.ceil(duration * 12) * 2;
    const data = new Map<string, number[]>();
    for (let i = 0; i <= frames; i++) {
      times.push((duration * i) / frames);
      pose(name, i / frames);
      for (const n of nodes)
        for (const k of ["position", "quaternion", "scale"] as const) {
          const key = n.name + "." + k;
          if (!data.has(key)) data.set(key, []);
          data.get(key)!.push(...n[k].toArray());
        }
    }
    pose("Idle", 0);
    for (const [key, values] of data) {
      const q = key.endsWith(".quaternion"),
        width = q ? 4 : 3;
      if (values.every((x, i) => Math.abs(x - values[i % width]) < 1e-6)) {
        // Omit constants identical to the bind pose.
        const [node, prop] = key.split(".");
        const base = root
          .getObjectByName(node)!
          [prop as "scale" | "quaternion" | "position"].toArray();
        if (base.every((v, i) => Math.abs(v - values[i]) < 1e-6)) continue;
        tracks.push(
          q
            ? new T.QuaternionKeyframeTrack(key, [0], values.slice(0, 4))
            : new T.VectorKeyframeTrack(key, [0], values.slice(0, 3)),
        );
      } else
        tracks.push(
          q
            ? new T.QuaternionKeyframeTrack(key, times, values)
            : new T.VectorKeyframeTrack(key, times, values),
        );
    }
    clips.push(new T.AnimationClip(name, duration, tracks).optimize());
  }
  return clips;
}
