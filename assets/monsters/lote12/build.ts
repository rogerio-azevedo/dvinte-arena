import * as T from "three";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { BESTIARIO_LOTE12_TOKENS } from "../../../lib/minis/bestiario-lote12";
import { exportGlb } from "../../../scripts/tokens/export";
import { sculpt, joint, vec as V, type Point } from "../forja/sculpt";
import { animateBiped, buildBiped, optimizeBipedGeometry, type BipedConfig } from "../lote11/biped";

const SIDES = [-1, 1] as const;
const { sin, cos, PI } = Math;
const UP = new T.Vector3(0, 1, 0);
const smooth = (v: number) => T.MathUtils.smoothstep(v, 0, 1);

interface QuadLegRig {
  side: -1 | 1;
  rear: boolean;
  hip: Point;
  footRest: Point;
  upper: T.Group;
  lower: T.Group;
  foot: T.Group;
}

interface AnimalRig {
  id: string;
  kind: "wolf" | "boar" | "bear" | "tiger";
  root: T.Group;
  body: T.Group;
  neck: T.Group;
  head: T.Group;
  jaw: T.Group;
  tail: T.Group[];
  quadLegs: QuadLegRig[];
  bodyY: number;
  collapseY: number;
}

function linkLimb(n: T.Group, a: T.Vector3, b: T.Vector3) {
  n.position.copy(a);
  const v = b.clone().sub(a);
  n.scale.set(1, Math.max(0.001, v.length()), 1);
  n.quaternion.setFromUnitVectors(UP, v.normalize());
}

function buildAnimal(kind: "wolf" | "boar" | "bear" | "tiger", id: string): AnimalRig {
  const { rock, rod, lit, finish } = sculpt();
  const root = new T.Group();
  root.name = "Root";

  const sc = kind === "bear" ? 1.24 : kind === "tiger" ? 1.14 : 0.88;
  const bodyY = (kind === "boar" ? 0.42 : kind === "bear" ? 0.52 : 0.48) * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);

  const bw = (kind === "bear" ? 0.32 : kind === "boar" ? 0.27 : 0.22) * sc;
  const bh = (kind === "bear" ? 0.28 : kind === "boar" ? 0.25 : 0.21) * sc;
  const bl = (kind === "tiger" ? 0.6 : kind === "boar" ? 0.48 : 0.56) * sc;

  const coat =
    kind === "wolf" ? 0x5c5854 : kind === "boar" ? 0x6c4230 : kind === "bear" ? 0x5e3b24 : 0xe48828;
  const dark =
    kind === "wolf" ? 0x2c2a28 : kind === "boar" ? 0x32221a : kind === "bear" ? 0x342014 : 0x1e1816;
  const belly =
    kind === "wolf" ? 0xb4afa6 : kind === "boar" ? 0x865c48 : kind === "bear" ? 0x7c5438 : 0xf4ead4;
  const eyeCol = lit(kind === "boar" ? 0xff4c24 : 0xffcc2a);

  rock(body, coat, [0, 0, 0], [bw, bh, bl], [0, 0, 0], true);
  rock(body, belly, [0, -bh * 0.42, 0], [bw * 0.82, bh * 0.48, bl * 0.82], [0, 0, 0], true);

  if (kind === "wolf") {
    rock(body, dark, [0, bh * 0.52, 0.04 * sc], [bw * 0.9, bh * 0.52, bl * 0.72], [0, 0, 0], true);
  } else if (kind === "boar") {
    for (let i = 0; i < 4; i++) {
      rod(body, dark, [0, bh * 0.75, (0.28 - i * 0.18) * sc], [0, bh * 1.4, (0.2 - i * 0.18) * sc], 0.04 * sc, 0.01 * sc, 4);
    }
  } else if (kind === "bear") {
    rock(body, dark, [0, bh * 0.6, bl * 0.3], [bw * 0.96, bh * 0.66, 0.24 * sc], [0, 0, 0], true);
  } else if (kind === "tiger") {
    for (let i = 0; i < 4; i++) {
      const z = (0.34 - i * 0.22) * sc;
      rock(body, dark, [0, bh * 0.38, z], [bw * 1.04, bh * 0.62, 0.045 * sc], [0, 0, 0], true);
    }
  }

  const neck = joint(body, "Neck", [0, 0.08 * sc, bl * 0.72]);
  rod(neck, coat, [0, 0, 0], [0, (kind === "boar" ? 0.06 : 0.16) * sc, 0.18 * sc], (kind === "bear" || kind === "boar" ? 0.19 : 0.14) * sc, (kind === "bear" || kind === "boar" ? 0.16 : 0.115) * sc, 7);

  const head = joint(neck, "Head", [0, (kind === "boar" ? 0.06 : 0.16) * sc, 0.18 * sc]);
  rock(head, coat, [0, 0.02 * sc, 0.05 * sc], [(kind === "bear" ? 0.165 : 0.135) * sc, (kind === "bear" ? 0.145 : 0.12) * sc, 0.15 * sc], [0, 0, 0], true);
  rod(head, kind === "boar" ? belly : coat, [0, 0, 0.13 * sc], [0, -0.02 * sc, (kind === "tiger" ? 0.26 : 0.31) * sc], 0.082 * sc, (kind === "boar" ? 0.06 : 0.048) * sc, 6);
  rock(head, dark, [0, 0, (kind === "tiger" ? 0.27 : 0.32) * sc], [0.032 * sc, 0.024 * sc, 0.022 * sc], [0, 0, 0], true);

  for (const s of SIDES) {
    if (kind === "bear" || kind === "tiger") {
      rock(head, coat, [s * 0.105 * sc, 0.12 * sc, -0.01 * sc], [0.045 * sc, 0.046 * sc, 0.028 * sc], [0, 0, 0], true);
    } else {
      rod(head, coat, [s * 0.085 * sc, 0.1 * sc, 0], [s * 0.115 * sc, 0.23 * sc, -0.02 * sc], 0.036 * sc, 0.008 * sc, 5);
    }
    rock(head, eyeCol, [s * 0.074 * sc, 0.055 * sc, 0.14 * sc], [0.022 * sc, 0.016 * sc, 0.014 * sc], [0, 0, 0], true);
    if (kind === "boar") {
      rod(head, 0xf2ecd4, [s * 0.065 * sc, -0.03 * sc, 0.2 * sc], [s * 0.155 * sc, 0.1 * sc, 0.31 * sc], 0.026 * sc, 0.006 * sc, 5);
    }
  }

  const jaw = joint(head, "Jaw", [0, -0.045 * sc, 0.07 * sc]);
  rod(jaw, belly, [0, -0.02 * sc, 0], [0, -0.03 * sc, 0.2 * sc], 0.06 * sc, 0.036 * sc, 5);

  const tail: T.Group[] = [];
  if (kind === "bear" || kind === "boar") {
    const t0 = joint(body, "Tail0", [0, 0.02 * sc, -bl * 0.84]);
    rod(t0, dark, [0, 0, 0], [0, -0.06 * sc, -0.14 * sc], 0.05 * sc, 0.022 * sc, 5);
    tail.push(t0);
  } else {
    const t0 = joint(body, "Tail0", [0, 0.04 * sc, -bl * 0.82]);
    rod(t0, coat, [0, 0, 0], [0, -0.06 * sc, -0.28 * sc], (kind === "wolf" ? 0.08 : 0.044) * sc, (kind === "wolf" ? 0.065 : 0.036) * sc, 6);
    const t1 = joint(t0, "Tail1", [0, -0.06 * sc, -0.28 * sc]);
    rod(t1, dark, [0, 0, 0], [0, -0.06 * sc, -0.28 * sc], (kind === "wolf" ? 0.065 : 0.036) * sc, 0.02 * sc, 6);
    tail.push(t0, t1);
  }

  const legR = (kind === "bear" ? 0.095 : kind === "boar" ? 0.068 : 0.064) * sc;
  const quadLegs: QuadLegRig[] = [];
  for (const def of [
    { name: "FR", side: -1 as const, rear: false, hip: [-bw * 0.7, -bh * 0.22, bl * 0.56] as Point, foot: [-bw * 0.76, 0, bl * 0.6] as Point },
    { name: "FL", side: 1 as const, rear: false, hip: [bw * 0.7, -bh * 0.22, bl * 0.56] as Point, foot: [bw * 0.76, 0, bl * 0.6] as Point },
    { name: "BR", side: -1 as const, rear: true, hip: [-bw * 0.7, -bh * 0.18, -bl * 0.56] as Point, foot: [-bw * 0.76, 0, -bl * 0.6] as Point },
    { name: "BL", side: 1 as const, rear: true, hip: [bw * 0.7, -bh * 0.18, -bl * 0.56] as Point, foot: [bw * 0.76, 0, -bl * 0.6] as Point },
  ]) {
    const upper = joint(root, `LegUpper${def.name}`);
    const lower = joint(root, `LegLower${def.name}`);
    const foot = joint(root, `Foot${def.name}`);
    rod(upper, coat, [0, 0, 0], [0, 1, 0], legR * 1.24, legR * 0.94, 6);
    rod(lower, coat, [0, 0, 0], [0, 1, 0], legR * 0.92, legR * 0.74, 6);
    rock(foot, dark, [0, 0.035 * sc, 0.02 * sc], [legR * 1.15, 0.038 * sc, legR * 1.35], [0, 0, 0], true);
    quadLegs.push({ side: def.side, rear: def.rear, hip: def.hip, footRest: def.foot, upper, lower, foot });
  }

  finish();
  optimizeBipedGeometry(root);
  return { id, kind, root, body, neck, head, jaw, tail, quadLegs, bodyY, collapseY: 0.14 * sc };
}

function animateAnimal(rig: AnimalRig, impactCueMs: number): T.AnimationClip[] {
  const isClaw = rig.kind === "bear" || rig.kind === "tiger";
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

    const bob = idle ? 0.02 * sin(u) : walk ? 0.036 * sin(2 * u) : 0;
    rig.body.position.set(0, rig.bodyY + bob - 0.06 * load + 0.04 * strike - 0.05 * flinch - fall * (rig.bodyY - rig.collapseY), 0.36 * strike - 0.12 * load - 0.1 * flinch);
    rig.body.rotation.set((isClaw ? -0.26 * load + 0.12 * strike : -0.14 * load + 0.14 * strike) - 0.14 * flinch + fall * 0.08, 0, (walk ? 0.03 * sin(u) : 0) + flinch * 0.14 + fall * 0.14);
    rig.body.scale.set(1 + fall * 0.12, 1 - fall * 0.56, 1);

    rig.neck.rotation.set((rig.kind === "boar" ? 0.25 * load - 0.35 * strike : -0.16 * load + 0.22 * strike) + 0.05 * sin(u) * (1 - fall) + 0.6 * fall, 0.08 * sin(u) * (1 - fall), 0);
    rig.head.rotation.set(-0.1 * load + 0.14 * strike - 0.12 * flinch + 0.2 * fall, 0, 0);
    rig.jaw.rotation.x = 0.06 + snap * 0.65 + flinch * 0.2 + fall * 0.18;

    for (let i = 0; i < rig.tail.length; i++) {
      rig.tail[i].rotation.set(0.08 * sin(u - i * 0.6) * (1 - fall) + 0.16 * fall, (walk ? 0.26 : 0.14) * sin(u - i * 0.8) * (1 - fall), 0);
    }

    rig.body.updateMatrixWorld(true);
    for (const leg of rig.quadLegs) {
      const a = V(leg.hip).applyMatrix4(rig.body.matrix);
      const b = V(leg.footRest);
      const phase = u + (leg.side > 0 ? PI : 0) + (leg.rear ? PI : 0);
      if (walk) {
        b.y += Math.max(0, sin(phase)) * 0.1;
        b.z -= cos(phase) * 0.17;
      }
      if (!leg.rear && isClaw && attack) {
        b.y += 0.34 * load + 0.18 * strike;
        b.z += 0.44 * strike;
      }
      b.x += leg.side * fall * 0.26;
      b.z += fall * (leg.rear ? -0.12 : 0.16);
      const m = a.clone().lerp(b, 0.5);
      m.z += (leg.rear ? -1 : 1) * 0.08;
      m.x += leg.side * 0.05;
      linkLimb(leg.upper, a, m);
      linkLimb(leg.lower, m, b);
      leg.foot.position.copy(b);
      leg.foot.rotation.set(0, 0, fall * leg.side * 0.35);
    }

    rig.root.updateMatrixWorld(true);
    const frameBox = new T.Box3().setFromObject(rig.root, true);
    if (Number.isFinite(frameBox.min.y)) {
      const shiftY = -frameBox.min.y;
      for (const child of rig.root.children) child.position.y += shiftY;
    }
  }

  pose("Idle", 0);
  const lengths: Record<string, number> = {
    Idle: 2.6,
    Walk: 1.06,
    Attack: impactCueMs * 0.002,
    Hit: 0.52,
    Death: 1.4,
  };

  const clips: T.AnimationClip[] = [];
  for (const [name, duration] of Object.entries(lengths)) {
    const times: number[] = [];
    const tracks: T.KeyframeTrack[] = [];
    const nodes: T.Group[] = [];
    rig.root.traverse((n) => {
      if (n instanceof T.Group && n !== rig.root) nodes.push(n);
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
        const base = rig.root
          .getObjectByName(node)!
          [prop as "scale" | "quaternion" | "position"].toArray();
        if (base.every((v, i) => Math.abs(v - values[i]) < 1e-5)) continue;
        tracks.push(
          q
            ? new T.QuaternionKeyframeTrack(key, [0], values.slice(0, 4))
            : new T.VectorKeyframeTrack(key, [0], values.slice(0, 3)),
        );
      } else {
        tracks.push(
          q
            ? new T.QuaternionKeyframeTrack(key, times, values)
            : new T.VectorKeyframeTrack(key, times, values),
        );
      }
    }
    clips.push(new T.AnimationClip(name, duration, tracks).optimize());
  }
  return clips;
}

const BIPED_CONFIGS: Record<string, BipedConfig> = {
  "wereboar-human-form": {
    id: "wereboar-human-form",
    scale: 0.98,
    headKind: "dwarf",
    build: "bulky",
    weaponRight: "battleaxe",
    offhandLeft: "shield",
    tail: "none",
    cloak: true,
    palette: {
      skin: 0xd4a482,
      hair: 0x5c3622,
      tunic: 0x563826,
      armor: 0x76543c,
      trim: 0x9c8258,
      weapon: 0xc2ccd6,
      weaponTrim: 0x6c4c2c,
      eye: 0xffa633,
      cloak: 0x483226,
    },
  },
  "wereboar-hybrid-form": {
    id: "wereboar-hybrid-form",
    scale: 1.04,
    headKind: "boar",
    build: "bulky",
    weaponRight: "battleaxe",
    offhandLeft: "shield",
    tail: "boar",
    palette: {
      skin: 0x6c4230,
      fur: 0x6c4230,
      snout: 0x865c48,
      hair: 0x2e1e18,
      tunic: 0x4e3222,
      armor: 0x6a4e36,
      trim: 0x9c8056,
      weapon: 0xc2ccd6,
      weaponTrim: 0x6c4c2c,
      eye: 0xff4822,
    },
  },
  "werebear-human-form": {
    id: "werebear-human-form",
    scale: 1.02,
    headKind: "dwarf",
    build: "bulky",
    weaponRight: "greataxe",
    offhandLeft: "none",
    tail: "none",
    cloak: true,
    palette: {
      skin: 0xd8aa86,
      hair: 0x4c2e1c,
      tunic: 0x384e34,
      armor: 0x5e422e,
      trim: 0xa48858,
      weapon: 0xd0d8e0,
      weaponTrim: 0x5c3e24,
      eye: 0xffcc44,
      cloak: 0x563822,
    },
  },
  "werebear-hybrid-form": {
    id: "werebear-hybrid-form",
    scale: 1.48,
    headKind: "bear",
    build: "hulking",
    weaponRight: "greataxe",
    offhandLeft: "none",
    tail: "boar",
    palette: {
      skin: 0x5e3b24,
      fur: 0x5e3b24,
      snout: 0x7c5438,
      hair: 0x342014,
      tunic: 0x32462e,
      armor: 0x4e3422,
      trim: 0x92784c,
      weapon: 0xd0d8e0,
      weaponTrim: 0x5c3e24,
      eye: 0xffb82a,
    },
  },
  "weretiger-human-form": {
    id: "weretiger-human-form",
    scale: 0.98,
    headKind: "human",
    build: "athletic",
    weaponRight: "glaive",
    offhandLeft: "none",
    tail: "none",
    cloak: true,
    palette: {
      skin: 0xd49c72,
      hair: 0x261a14,
      tunic: 0x86461c,
      armor: 0xc28c38,
      trim: 0xe6be56,
      weapon: 0xd4dde6,
      weaponTrim: 0x5c3e24,
      eye: 0xffcc22,
      cloak: 0xa85c22,
    },
  },
  "weretiger-hybrid-form": {
    id: "weretiger-hybrid-form",
    scale: 1.42,
    headKind: "tiger",
    build: "bulky",
    weaponRight: "claw",
    offhandLeft: "claw",
    tail: "tiger",
    palette: {
      skin: 0xe48828,
      fur: 0xe48828,
      snout: 0xf4ead4,
      stripe: 0x1e1816,
      hair: 0x1e1816,
      tunic: 0x6e3616,
      armor: 0x9c6c28,
      trim: 0xdcb448,
      weapon: 0xf2ecd8,
      weaponTrim: 0x9c6c28,
      eye: 0xffe033,
    },
  },
};

const ANIMAL_KINDS: Record<string, "wolf" | "boar" | "bear" | "tiger"> = {
  "werewolf-wolf-form": "wolf",
  "wereboar-boar-form": "boar",
  "werebear-bear-form": "bear",
  "weretiger-tiger-form": "tiger",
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

  for (const token of BESTIARIO_LOTE12_TOKENS) {
    let root: T.Group;
    let clips: T.AnimationClip[];
    const bipedCfg = BIPED_CONFIGS[token.id];
    if (bipedCfg) {
      const rig = buildBiped(bipedCfg);
      root = rig.root;
      clips = animateBiped(rig, token.impactCueMs ?? 475);
    } else {
      const rig = buildAnimal(ANIMAL_KINDS[token.id], token.id);
      root = rig.root;
      clips = animateAnimal(rig, token.impactCueMs ?? 475);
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

  writeFileSync(resolve(process.cwd(), "assets/monsters/lote12/manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
