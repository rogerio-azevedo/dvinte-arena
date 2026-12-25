import * as T from "three";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { BESTIARIO_LOTE13_TOKENS } from "../../../lib/minis/bestiario-lote13";
import { exportGlb } from "../../../scripts/tokens/export";
import { sculpt, joint, vec as V, type Point } from "../forja/sculpt";
import { animateBiped, buildBiped, optimizeBipedGeometry, type BipedConfig } from "../lote11/biped";

const SIDES = [-1, 1] as const;
const { sin, cos, PI } = Math;
const UP = new T.Vector3(0, 1, 0);
const smooth = (v: number) => T.MathUtils.smoothstep(v, 0, 1);

function linkLimb(n: T.Group, a: T.Vector3, b: T.Vector3) {
  n.position.copy(a);
  const v = b.clone().sub(a);
  n.scale.set(1, Math.max(0.001, v.length()), 1);
  n.quaternion.setFromUnitVectors(UP, v.normalize());
}

function buildDireBoarForm(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const root = new T.Group();
  root.name = "Root";

  const sc = 1.26;
  const bodyY = 0.44 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);
  const bw = 0.31 * sc;
  const bh = 0.28 * sc;
  const bl = 0.54 * sc;

  const coat = 0x523426;
  const dark = 0x261a16;
  const belly = 0x76503c;
  const ivory = 0xf2ebd2;
  const eyeCol = lit(0xff421c);

  rock(body, coat, [0, 0.02 * sc, 0], [bw, bh, bl], [0, 0, 0], true);
  rock(body, belly, [0, -bh * 0.42, 0], [bw * 0.82, bh * 0.48, bl * 0.8], [0, 0, 0], true);
  for (let i = 0; i < 5; i++) {
    rod(body, dark, [0, bh * 0.78, (0.34 - i * 0.17) * sc], [0, bh * 1.62, (0.24 - i * 0.17) * sc], 0.048 * sc, 0.01 * sc, 4);
  }

  const neck = joint(body, "Neck", [0, 0.08 * sc, bl * 0.7]);
  rod(neck, coat, [0, 0, 0], [0, 0.06 * sc, 0.2 * sc], 0.22 * sc, 0.18 * sc, 7);
  const head = joint(neck, "Head", [0, 0.06 * sc, 0.2 * sc]);
  rock(head, coat, [0, 0.02 * sc, 0.06 * sc], [0.165 * sc, 0.14 * sc, 0.17 * sc], [0, 0, 0], true);
  rod(head, belly, [0, 0, 0.15 * sc], [0, -0.02 * sc, 0.34 * sc], 0.095 * sc, 0.072 * sc, 7);
  rock(head, dark, [0, -0.01 * sc, 0.35 * sc], [0.056 * sc, 0.044 * sc, 0.028 * sc], [0, 0, 0], true);
  for (const s of SIDES) {
    rod(head, coat, [s * 0.1 * sc, 0.11 * sc, 0], [s * 0.14 * sc, 0.24 * sc, -0.02 * sc], 0.04 * sc, 0.01 * sc, 5);
    rock(head, eyeCol, [s * 0.09 * sc, 0.06 * sc, 0.16 * sc], [0.024 * sc, 0.018 * sc, 0.016 * sc], [0, 0, 0], true);
    // Massive curving dire boar tusks!
    rod(head, ivory, [s * 0.078 * sc, -0.04 * sc, 0.2 * sc], [s * 0.22 * sc, 0.16 * sc, 0.36 * sc], 0.036 * sc, 0.008 * sc, 6);
  }
  const jaw = joint(head, "Jaw", [0, -0.05 * sc, 0.08 * sc]);
  rod(jaw, belly, [0, -0.02 * sc, 0], [0, -0.03 * sc, 0.22 * sc], 0.07 * sc, 0.045 * sc, 5);

  const tail = joint(body, "Tail0", [0, 0.02 * sc, -bl * 0.84]);
  rod(tail, dark, [0, 0, 0], [0, -0.06 * sc, -0.18 * sc], 0.044 * sc, 0.018 * sc, 5);

  const legR = 0.082 * sc;
  const quadLegs = [
    { name: "FR", side: -1 as const, rear: false, hip: [-bw * 0.7, -bh * 0.22, bl * 0.56] as Point, foot: [-bw * 0.78, 0, bl * 0.62] as Point },
    { name: "FL", side: 1 as const, rear: false, hip: [bw * 0.7, -bh * 0.22, bl * 0.56] as Point, foot: [bw * 0.78, 0, bl * 0.62] as Point },
    { name: "BR", side: -1 as const, rear: true, hip: [-bw * 0.7, -bh * 0.18, -bl * 0.56] as Point, foot: [-bw * 0.78, 0, -bl * 0.62] as Point },
    { name: "BL", side: 1 as const, rear: true, hip: [bw * 0.7, -bh * 0.18, -bl * 0.56] as Point, foot: [bw * 0.78, 0, -bl * 0.62] as Point },
  ].map((def) => {
    const upper = joint(root, `LegUpper${def.name}`);
    const lower = joint(root, `LegLower${def.name}`);
    const foot = joint(root, `Foot${def.name}`);
    rod(upper, coat, [0, 0, 0], [0, 1, 0], legR * 1.24, legR * 0.94, 6);
    rod(lower, coat, [0, 0, 0], [0, 1, 0], legR * 0.92, legR * 0.74, 6);
    rock(foot, dark, [0, 0.036 * sc, 0.02 * sc], [legR * 1.15, 0.04 * sc, legR * 1.35], [0, 0, 0], true);
    return { ...def, footRest: def.foot, upper, lower, foot };
  });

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
    const strike = attack ? bell(0.24, 0.5, 0.82) : 0;
    const snap = attack ? bell(0.14, 0.38, 0.54) : 0;
    const flinch = hit ? bell(0, 0.28, 1.0) : 0;
    const fall = death ? smooth((t - 0.12) / 0.76) : 0;

    const bob = idle ? 0.02 * sin(u) : walk ? 0.04 * sin(2 * u) : 0;
    body.position.set(0, bodyY + bob - 0.06 * load + 0.04 * strike - 0.05 * flinch - fall * (bodyY - 0.16 * sc), 0.42 * strike - 0.14 * load - 0.12 * flinch);
    body.rotation.set(-0.14 * load + 0.16 * strike - 0.14 * flinch + fall * 0.08, 0, (walk ? 0.03 * sin(u) : 0) + flinch * 0.14 + fall * 0.14);
    body.scale.set(1 + fall * 0.12, 1 - fall * 0.56, 1);

    neck.rotation.set(0.28 * load - 0.36 * strike + 0.05 * sin(u) * (1 - fall) + 0.58 * fall, 0.08 * sin(u) * (1 - fall), 0);
    head.rotation.set(-0.12 * load + 0.16 * strike - 0.12 * flinch + 0.2 * fall, 0, 0);
    jaw.rotation.x = 0.06 + snap * 0.58 + flinch * 0.2 + fall * 0.18;
    tail.rotation.set(0.1 * sin(u) * (1 - fall) + 0.18 * fall, 0.2 * sin(u) * (1 - fall), 0);

    body.updateMatrixWorld(true);
    for (const leg of quadLegs) {
      const a = V(leg.hip).applyMatrix4(body.matrix);
      const b = V(leg.footRest);
      const phase = u + (leg.side > 0 ? PI : 0) + (leg.rear ? PI : 0);
      if (walk) {
        b.y += Math.max(0, sin(phase)) * 0.11;
        b.z -= cos(phase) * 0.19;
      }
      b.x += leg.side * fall * 0.28;
      b.z += fall * (leg.rear ? -0.14 : 0.18);
      const m = a.clone().lerp(b, 0.5);
      m.z += (leg.rear ? -1 : 1) * 0.09;
      m.x += leg.side * 0.06;
      linkLimb(leg.upper, a, m);
      linkLimb(leg.lower, m, b);
      leg.foot.position.copy(b);
      leg.foot.rotation.set(0, 0, fall * leg.side * 0.35);
    }

    root.updateMatrixWorld(true);
    const frameBox = new T.Box3().setFromObject(root, true);
    if (Number.isFinite(frameBox.min.y)) {
      const shiftY = -frameBox.min.y;
      for (const child of root.children) child.position.y += shiftY;
    }
  }

  pose("Idle", 0);
  const lengths: Record<string, number> = { Idle: 2.6, Walk: 1.06, Attack: impactCueMs * 0.002, Hit: 0.52, Death: 1.4 };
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

const BIPED_CONFIGS: Record<string, BipedConfig> = {
  "blue-1st-level-psion-telepath": {
    id: "blue-1st-level-psion-telepath",
    scale: 0.72,
    headKind: "goblin",
    build: "lean",
    weaponRight: "staff",
    offhandLeft: "none",
    tail: "none",
    cloak: true,
    palette: {
      skin: 0x3b6ea6,
      hair: 0x1c2844,
      tunic: 0x2c285e,
      armor: 0x423c84,
      trim: 0x72c8ff,
      weapon: 0x76dcff,
      weaponTrim: 0x4c3c28,
      eye: 0xc266ff,
      cloak: 0x22204a,
    },
  },
  "drow-1st-level-warrior": {
    id: "drow-1st-level-warrior",
    scale: 0.96,
    headKind: "elf",
    build: "lean",
    weaponRight: "rapier",
    offhandLeft: "buckler",
    tail: "none",
    cloak: true,
    palette: {
      skin: 0x2e2a36,
      hair: 0xf2f4f8,
      tunic: 0x221a30,
      armor: 0x4a3862,
      trim: 0xb6b8cc,
      weapon: 0xdce4ee,
      weaponTrim: 0x8672a8,
      eye: 0xff5252,
      cloak: 0x1c1428,
    },
  },
  "duergar-1st-level-warrior": {
    id: "duergar-1st-level-warrior",
    scale: 0.84,
    headKind: "dwarf",
    build: "bulky",
    weaponRight: "morningstar",
    offhandLeft: "shield",
    tail: "none",
    helmet: true,
    palette: {
      skin: 0x767c84,
      hair: 0x4c525a,
      tunic: 0x3c3c44,
      armor: 0x545862,
      trim: 0x988868,
      weapon: 0xaeb6c0,
      weaponTrim: 0x543c26,
      eye: 0xffa042,
    },
  },
  gnoll: {
    id: "gnoll",
    scale: 1.04,
    headKind: "gnoll",
    build: "hunched",
    weaponRight: "battleaxe",
    offhandLeft: "shield",
    tail: "wolf",
    palette: {
      skin: 0xa48054,
      fur: 0x9a764c,
      snout: 0x543e2c,
      hair: 0x362418,
      tunic: 0x4e3624,
      armor: 0x6a543c,
      trim: 0x9c8256,
      weapon: 0xbec6ce,
      weaponTrim: 0x5c3e24,
      eye: 0xffd233,
    },
  },
  "goblin-adept": {
    id: "goblin-adept",
    scale: 0.72,
    headKind: "goblin",
    build: "hunched",
    weaponRight: "staff",
    offhandLeft: "dagger",
    tail: "none",
    hood: true,
    cloak: true,
    palette: {
      skin: 0x648844,
      hair: 0x26201a,
      tunic: 0x6c2824,
      armor: 0x4e382a,
      trim: 0xc29e52,
      weapon: 0xc8d0d6,
      weaponTrim: 0x5c3e24,
      eye: 0xffd22a,
      cloak: 0x5a1e1c,
    },
  },
  lizardfolk: {
    id: "lizardfolk",
    scale: 1.0,
    headKind: "lizard",
    build: "athletic",
    weaponRight: "claw",
    offhandLeft: "shield",
    tail: "lizard",
    palette: {
      skin: 0x527846,
      fur: 0x527846,
      snout: 0x6a9056,
      hair: 0x86a852,
      tunic: 0x5c442c,
      armor: 0x765a3a,
      trim: 0xc8bc92,
      weapon: 0xe6e0cc,
      weaponTrim: 0x5c442c,
      eye: 0xffd428,
    },
  },
  "svirfneblin-1st-level-warrior": {
    id: "svirfneblin-1st-level-warrior",
    scale: 0.72,
    headKind: "dwarf",
    build: "bulky",
    weaponRight: "battleaxe",
    offhandLeft: "buckler",
    tail: "none",
    helmet: true,
    palette: {
      skin: 0x686e78,
      hair: 0x4a5058,
      tunic: 0x424852,
      armor: 0x626874,
      trim: 0xa0b0c2,
      weapon: 0xc4ccd4,
      weaponTrim: 0x5c4028,
      eye: 0x72d8ff,
    },
  },
  troglodyte: {
    id: "troglodyte",
    scale: 0.96,
    headKind: "lizard",
    build: "hunched",
    weaponRight: "club",
    offhandLeft: "claw",
    tail: "lizard",
    palette: {
      skin: 0x6e7c66,
      fur: 0x6e7c66,
      snout: 0x88967c,
      hair: 0x9ca476,
      tunic: 0x4a4236,
      armor: 0x5c5646,
      trim: 0xa89c78,
      weapon: 0x7c5c3c,
      weaponTrim: 0x6c4e32,
      eye: 0xffe44a,
    },
  },
  "hill-giant-dire-wereboar-giant-form": {
    id: "hill-giant-dire-wereboar-giant-form",
    scale: 1.56,
    headKind: "giant",
    build: "hulking",
    weaponRight: "club",
    offhandLeft: "none",
    tail: "none",
    cloak: true,
    palette: {
      skin: 0xba8a64,
      hair: 0x3e2a1c,
      tunic: 0x5c3e2a,
      armor: 0x765238,
      trim: 0x9e805a,
      weapon: 0x6c4c2e,
      weaponTrim: 0x523820,
      eye: 0xffaa38,
      cloak: 0x4e3222,
    },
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

  for (const token of BESTIARIO_LOTE13_TOKENS) {
    let root: T.Group;
    let clips: T.AnimationClip[];
    const bipedCfg = BIPED_CONFIGS[token.id];
    if (bipedCfg) {
      const rig = buildBiped(bipedCfg);
      root = rig.root;
      clips = animateBiped(rig, token.impactCueMs ?? 465);
    } else {
      const built = buildDireBoarForm(token.impactCueMs ?? 510);
      root = built.root;
      clips = built.clips;
    }

    const outPath = resolve(outDir, `${token.id}.glb`);
    await exportGlb(root, clips, outPath);

    const bytes = readFileSync(outPath);
    const sha256 = createHash("sha256").update(bytes).digest("hex");
    manifest.push({
      id: token.id,
      size: token.size,
      targetHeight: token.targetHeight,
      url: token.url,
      bytes: bytes.length,
      sha256,
      clips: clips.map((c) => ({ name: c.name, duration: Number(c.duration.toFixed(3)) })),
    });
    console.log(
      `Built ${token.id} (${token.size}) -> ${(bytes.length / 1024).toFixed(1)} KB [${clips.map((c) => `${c.name}:${c.duration.toFixed(2)}s`).join(", ")}]`,
    );
  }

  writeFileSync(resolve(process.cwd(), "assets/monsters/lote13/manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
