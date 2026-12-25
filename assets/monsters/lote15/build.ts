import * as T from "three";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { BESTIARIO_LOTE15_TOKENS } from "../../../lib/minis/bestiario-lote15";
import { exportGlb } from "../../../scripts/tokens/export";
import { sculpt, joint } from "../forja/sculpt";
import { optimizeBipedGeometry } from "../lote11/biped";
import { buildAndAnimateCentipede, type CentipedeConfig } from "../lote14/centipede";

const SIDES = [-1, 1] as const;
const { sin, cos, PI } = Math;
const smooth = (v: number) => T.MathUtils.smoothstep(v, 0, 1);

interface ScorpionConfig {
  id: string;
  scale: number;
  chitin: number;
  plate: number;
  claws: number;
  stinger: number;
  eye: number;
}

interface SpiderConfig {
  id: string;
  scale: number;
  chitin: number;
  accent: number;
  legs: number;
  eye: number;
}

function bakeClips(root: T.Group, pose: (name: string, t: number) => void, lengths: Record<string, number>) {
  pose("Idle", 0);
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
  return clips;
}

function buildAndAnimateScorpion(cfg: ScorpionConfig, impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const sc = cfg.scale;
  const eyeCol = lit(cfg.eye);
  const stingerGlow = lit(cfg.stinger);

  const root = new T.Group();
  root.name = "Root";

  const bodyY = 0.28 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);
  rock(body, cfg.chitin, [0, 0.04 * sc, 0], [0.28 * sc, 0.14 * sc, 0.44 * sc], [0, 0, 0], true);
  for (let i = 0; i < 3; i++) {
    rock(body, cfg.plate, [0, 0.13 * sc, (0.2 - i * 0.18) * sc], [0.24 * sc, 0.06 * sc, 0.12 * sc], [0, 0, 0], true);
  }
  for (const s of SIDES) {
    rock(body, eyeCol, [s * 0.09 * sc, 0.1 * sc, 0.4 * sc], [0.025 * sc, 0.022 * sc, 0.02 * sc], [0, 0, 0], true);
    rod(body, cfg.claws, [s * 0.05 * sc, 0.02 * sc, 0.42 * sc], [s * 0.04 * sc, -0.02 * sc, 0.52 * sc], 0.024 * sc, 0.008 * sc, 4);
  }

  // Twin oversized articulated pincer arms
  const arms: { side: -1 | 1; base: T.Group; claw: T.Group }[] = [];
  for (const s of SIDES) {
    const base = joint(body, `PincerBase${s > 0 ? "L" : "R"}`, [s * 0.24 * sc, 0.04 * sc, 0.32 * sc]);
    rod(base, cfg.chitin, [0, 0, 0], [s * 0.22 * sc, 0.04 * sc, 0.28 * sc], 0.065 * sc, 0.052 * sc, 6);
    const claw = joint(base, `PincerClaw${s > 0 ? "L" : "R"}`, [s * 0.22 * sc, 0.04 * sc, 0.28 * sc]);
    rock(claw, cfg.claws, [0, 0.02 * sc, 0.12 * sc], [0.11 * sc, 0.09 * sc, 0.16 * sc], [0, -s * 0.25, 0], true);
    rod(claw, cfg.plate, [s * 0.04 * sc, 0.03 * sc, 0.22 * sc], [0, 0.02 * sc, 0.42 * sc], 0.042 * sc, 0.01 * sc, 5);
    rod(claw, cfg.plate, [-s * 0.04 * sc, 0.01 * sc, 0.22 * sc], [0, 0, 0.39 * sc], 0.036 * sc, 0.009 * sc, 5);
    arms.push({ side: s, base, claw });
  }

  // Arched segmented venomous tail curving high over back!
  const tail: T.Group[] = [];
  let tp = body;
  for (let i = 0; i < 4; i++) {
    const seg = joint(tp, `Tail${i}`, i === 0 ? [0, 0.08 * sc, -0.4 * sc] : [0, 0.18 * sc, -0.06 * sc]);
    rod(seg, i % 2 === 0 ? cfg.chitin : cfg.plate, [0, 0, 0], [0, 0.2 * sc, -0.06 * sc], (0.095 - i * 0.015) * sc, (0.082 - i * 0.014) * sc, 6);
    if (i === 3) {
      rock(seg, cfg.claws, [0, 0.22 * sc, -0.04 * sc], [0.085 * sc, 0.085 * sc, 0.1 * sc], [0, 0, 0], true);
      rod(seg, stingerGlow, [0, 0.22 * sc, 0.02 * sc], [0, 0.18 * sc, 0.24 * sc], 0.036 * sc, 0.007 * sc, 5);
    }
    tail.push(seg);
    tp = seg;
  }

  // 8 jointed arachnid legs
  const legs: { idx: number; side: -1 | 1; baseYaw: number; hip: T.Group; knee: T.Group }[] = [];
  const yaws = [0.55, 0.18, -0.18, -0.55];
  for (const side of SIDES) {
    for (let idx = 0; idx < 4; idx++) {
      const zOff = (0.24 - idx * 0.16) * sc;
      const baseYaw = side * yaws[idx];
      const hip = joint(body, `LegHip${side > 0 ? "L" : "R"}${idx}`, [side * 0.24 * sc, -0.02 * sc, zOff]);
      hip.rotation.y = baseYaw;
      rod(hip, cfg.chitin, [0, 0, 0], [side * 0.24 * sc, 0.1 * sc, 0], 0.036 * sc, 0.026 * sc, 5);
      const knee = joint(hip, `LegKnee${side > 0 ? "L" : "R"}${idx}`, [side * 0.24 * sc, 0.1 * sc, 0]);
      rod(knee, cfg.plate, [0, 0, 0], [side * 0.24 * sc, -0.34 * sc, 0], 0.026 * sc, 0.011 * sc, 5);
      legs.push({ idx, side, baseYaw, hip, knee });
    }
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

    body.position.set(0, bodyY + (idle ? 0.02 * sin(u) * sc : 0) - 0.04 * flinch * sc - fall * 0.14 * sc, (0.38 * strike - 0.12 * load - 0.1 * flinch) * sc);
    body.rotation.set(-0.14 * load + 0.16 * strike - 0.14 * flinch + 0.08 * fall, 0, flinch * 0.14 + 0.16 * fall);
    body.scale.set(1 + fall * 0.12, 1 - fall * 0.54, 1);

    for (const a of arms) {
      a.base.rotation.set(-0.18 * load + 0.12 * strike + 0.1 * fall, a.side * (0.28 * load - 0.32 * strike + 0.06 * sin(u) * (1 - fall)), a.side * (0.12 * load - 0.24 * fall));
      a.claw.rotation.set(0, -a.side * (0.14 * load - 0.24 * strike), 0);
    }

    // Arch tail gracefully forward over carapace in Idle/Attack; drop completely flat backward in Death!
    for (let i = 0; i < tail.length; i++) {
      const archBase = i === 0 ? 0.12 : i === 1 ? 0.48 : i === 2 ? 0.58 : 0.65;
      const deathDrop = i === 0 ? -1.42 : -0.08;
      tail[i].rotation.set(
        archBase * (1 - fall) + deathDrop * fall + (i < 2 ? -0.18 * load + 0.34 * strike : 0.18 * strike) + 0.04 * sin(u - i * 0.5) * (1 - fall),
        0.08 * sin(u - i * 0.6) * (1 - fall),
        0,
      );
    }

    for (const l of legs) {
      const ph = u * (walk ? 2 : 1) + l.idx * 1.4 + (l.side > 0 ? PI : 0);
      l.hip.rotation.set(0, l.baseYaw + (walk ? 0.24 : 0.04) * cos(ph) * (1 - fall), l.side * ((walk ? Math.max(0, sin(ph)) * 0.24 : 0.04 * sin(ph)) * (1 - fall) - 0.36 * fall));
      l.knee.rotation.set(0, 0, l.side * (0.56 * fall));
    }

    root.updateMatrixWorld(true);
    const frameBox = new T.Box3().setFromObject(root, true);
    if (Number.isFinite(frameBox.min.y)) {
      const shiftY = -frameBox.min.y;
      for (const child of root.children) child.position.y += shiftY;
    }
  }

  const clips = bakeClips(root, pose, {
    Idle: 2.6,
    Walk: 1.06,
    Attack: impactCueMs * 0.002,
    Hit: 0.52,
    Death: 1.4,
  });
  return { root, clips };
}

function buildAndAnimateSpider(cfg: SpiderConfig, impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const sc = cfg.scale;
  const eyeCol = lit(cfg.eye);

  const root = new T.Group();
  root.name = "Root";

  const bodyY = 0.58 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);
  rock(body, cfg.chitin, [0, 0.04 * sc, 0.2 * sc], [0.22 * sc, 0.17 * sc, 0.26 * sc], [0, 0, 0], true);
  rock(body, cfg.chitin, [0, 0.14 * sc, -0.32 * sc], [0.38 * sc, 0.32 * sc, 0.44 * sc], [0.14, 0, 0], true);
  // Iconic dorsal markings / hourglass
  rock(body, cfg.accent, [0, 0.42 * sc, -0.26 * sc], [0.16 * sc, 0.06 * sc, 0.2 * sc], [0.14, 0, 0], true);
  rock(body, cfg.accent, [0, 0.36 * sc, -0.52 * sc], [0.12 * sc, 0.05 * sc, 0.14 * sc], [0.14, 0, 0], true);

  for (const s of SIDES) {
    rock(body, eyeCol, [s * 0.065 * sc, 0.08 * sc, 0.44 * sc], [0.036 * sc, 0.034 * sc, 0.026 * sc], [0, 0, 0], true);
    rock(body, eyeCol, [s * 0.13 * sc, 0.06 * sc, 0.4 * sc], [0.024 * sc, 0.022 * sc, 0.02 * sc], [0, 0, 0], true);
    rod(body, cfg.accent, [s * 0.075 * sc, -0.02 * sc, 0.42 * sc], [s * 0.05 * sc, -0.18 * sc, 0.54 * sc], 0.04 * sc, 0.009 * sc, 5);
  }

  const legs: { idx: number; side: -1 | 1; baseYaw: number; hip: T.Group; knee: T.Group }[] = [];
  const yaws = [0.68, 0.24, -0.22, -0.66];
  for (const side of SIDES) {
    for (let idx = 0; idx < 4; idx++) {
      const zOff = (0.28 - idx * 0.14) * sc;
      const baseYaw = side * yaws[idx];
      const hip = joint(body, `LegHip${side > 0 ? "L" : "R"}${idx}`, [side * 0.18 * sc, 0, zOff]);
      hip.rotation.y = baseYaw;
      rod(hip, cfg.legs, [0, 0, 0], [side * 0.44 * sc, 0.28 * sc, 0], 0.044 * sc, 0.032 * sc, 5);
      const knee = joint(hip, `LegKnee${side > 0 ? "L" : "R"}${idx}`, [side * 0.44 * sc, 0.28 * sc, 0]);
      rod(knee, cfg.chitin, [0, 0, 0], [side * 0.36 * sc, -0.84 * sc, 0], 0.032 * sc, 0.014 * sc, 5);
      legs.push({ idx, side, baseYaw, hip, knee });
    }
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

    const bob = idle ? 0.025 * sin(u) * sc : walk ? 0.04 * sin(2 * u) * sc : 0;
    body.position.set(0, bodyY + bob + 0.08 * load * sc - 0.05 * flinch * sc - fall * 0.38 * sc, (0.4 * strike - 0.14 * load - 0.1 * flinch) * sc);
    body.rotation.set(-0.24 * load + 0.16 * strike - 0.16 * flinch + 0.08 * fall, 0, flinch * 0.14 + 0.14 * fall);
    body.scale.set(1 + fall * 0.12, 1 - fall * 0.58, 1);

    for (const l of legs) {
      const ph = u * (walk ? 2 : 1) + l.idx * 1.4 + (l.side > 0 ? PI : 0);
      const frontLift = l.idx === 0 ? 0.48 * load + 0.34 * strike : 0;
      l.hip.rotation.set(0, l.baseYaw + (walk ? 0.24 : 0.04) * cos(ph) * (1 - fall), l.side * ((walk ? Math.max(0, sin(ph)) * 0.26 : 0.04 * sin(ph)) * (1 - fall) + frontLift - 0.42 * fall));
      l.knee.rotation.set(0, 0, l.side * (-0.18 * frontLift + 0.62 * fall));
    }

    root.updateMatrixWorld(true);
    const frameBox = new T.Box3().setFromObject(root, true);
    if (Number.isFinite(frameBox.min.y)) {
      const shiftY = -frameBox.min.y;
      for (const child of root.children) child.position.y += shiftY;
    }
  }

  const clips = bakeClips(root, pose, {
    Idle: 2.6,
    Walk: 1.06,
    Attack: impactCueMs * 0.002,
    Hit: 0.52,
    Death: 1.4,
  });
  return { root, clips };
}

const CENTIPEDES: Record<string, CentipedeConfig> = {
  "monstrous-centipede-gargantuan": {
    id: "monstrous-centipede-gargantuan",
    scale: 2.08,
    chitin: 0x241c20,
    plate: 0xc24822,
    legs: 0x161214,
    eye: 0xffb822,
  },
  "monstrous-centipede-colossal": {
    id: "monstrous-centipede-colossal",
    scale: 2.75,
    chitin: 0x2a1834,
    plate: 0xdca432,
    legs: 0x1a1020,
    eye: 0xff4433,
  },
};

const SCORPIONS: Record<string, ScorpionConfig> = {
  "monstrous-scorpion-medium": {
    id: "monstrous-scorpion-medium",
    scale: 0.86,
    chitin: 0x7c4624,
    plate: 0xb47434,
    claws: 0x5c2e16,
    stinger: 0xffe044,
    eye: 0xff5222,
  },
  "monstrous-scorpion-large": {
    id: "monstrous-scorpion-large",
    scale: 1.32,
    chitin: 0x58341c,
    plate: 0x9c6628,
    claws: 0x3e2212,
    stinger: 0xffb822,
    eye: 0xff4422,
  },
  "monstrous-scorpion-huge": {
    id: "monstrous-scorpion-huge",
    scale: 1.82,
    chitin: 0x3c1c1c,
    plate: 0xb68638,
    claws: 0x5c221e,
    stinger: 0xff6222,
    eye: 0xffd02a,
  },
  "monstrous-scorpion-gargantuan": {
    id: "monstrous-scorpion-gargantuan",
    scale: 2.4,
    chitin: 0x222024,
    plate: 0xd67c22,
    claws: 0x36241c,
    stinger: 0x58ff66,
    eye: 0xffa622,
  },
  "monstrous-scorpion-colossal": {
    id: "monstrous-scorpion-colossal",
    scale: 3.12,
    chitin: 0x1c1418,
    plate: 0xaa2420,
    claws: 0x2e1818,
    stinger: 0xff3822,
    eye: 0xffe433,
  },
};

const SPIDERS: Record<string, SpiderConfig> = {
  "monstrous-spider-huge": {
    id: "monstrous-spider-huge",
    scale: 1.54,
    chitin: 0x2c303a,
    accent: 0xb82824,
    legs: 0x1e2028,
    eye: 0xff3822,
  },
  "monstrous-spider-gargantuan": {
    id: "monstrous-spider-gargantuan",
    scale: 2.08,
    chitin: 0x281c34,
    accent: 0x5c3688,
    legs: 0x1a1424,
    eye: 0x52ff76,
  },
  "monstrous-spider-colossal": {
    id: "monstrous-spider-colossal",
    scale: 2.74,
    chitin: 0x16161c,
    accent: 0xc81e1c,
    legs: 0x26242a,
    eye: 0xff2822,
  },
};

async function main() {
  const outDir = resolve(process.cwd(), "public/minis/tokens/monsters");
  const manifest: {
    id: string;
    size: string;
    targetHeight: number;
    url: string;
    bytes: number;
    sha256: string;
    clips: { name: string; duration: number }[];
  }[] = [];

  for (const token of BESTIARIO_LOTE15_TOKENS) {
    const built = CENTIPEDES[token.id]
      ? buildAndAnimateCentipede(CENTIPEDES[token.id], token.impactCueMs ?? 580)
      : SCORPIONS[token.id]
        ? buildAndAnimateScorpion(SCORPIONS[token.id], token.impactCueMs ?? 520)
        : buildAndAnimateSpider(SPIDERS[token.id], token.impactCueMs ?? 560);

    const outPath = resolve(outDir, `${token.id}.glb`);
    await exportGlb(built.root, built.clips, outPath);

    const bytes = readFileSync(outPath);
    const sha256 = createHash("sha256").update(bytes).digest("hex");
    manifest.push({
      id: token.id,
      size: token.size,
      targetHeight: token.targetHeight,
      url: token.url,
      bytes: bytes.length,
      sha256,
      clips: built.clips.map((c) => ({ name: c.name, duration: Number(c.duration.toFixed(3)) })),
    });
    console.log(
      `Built ${token.id} (${token.size}) -> ${(bytes.length / 1024).toFixed(1)} KB [${built.clips.map((c) => `${c.name}:${c.duration.toFixed(2)}s`).join(", ")}]`,
    );
  }

  writeFileSync(resolve(process.cwd(), "assets/monsters/lote15/manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
