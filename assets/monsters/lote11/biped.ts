import * as T from "three";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { sculpt, joint } from "../forja/sculpt";

const SIDES = [-1, 1] as const;

export type BipedHeadKind =
  | "human"
  | "rat"
  | "wolf"
  | "boar"
  | "bear"
  | "tiger"
  | "lizard"
  | "goblin"
  | "elf"
  | "dwarf"
  | "gnoll"
  | "giant"
  | "ogre"
  | "ettin";

export type BipedWeapon =
  | "rapier"
  | "longsword"
  | "battleaxe"
  | "greataxe"
  | "glaive"
  | "club"
  | "staff"
  | "claw"
  | "spear"
  | "morningstar";

export type BipedOffhand = "none" | "buckler" | "shield" | "claw" | "dagger";

export interface BipedConfig {
  id: string;
  scale: number;
  headKind: BipedHeadKind;
  build: "lean" | "athletic" | "hunched" | "bulky" | "hulking";
  weaponRight: BipedWeapon;
  offhandLeft: BipedOffhand;
  tail: "none" | "rat" | "wolf" | "tiger" | "lizard" | "boar";
  hood?: boolean;
  cloak?: boolean;
  helmet?: boolean;
  horns?: boolean;
  palette: {
    skin: number;
    fur?: number;
    hair: number;
    tunic: number;
    armor: number;
    trim: number;
    weapon: number;
    weaponTrim: number;
    eye: number;
    snout?: number;
    cloak?: number;
    stripe?: number;
  };
}

export interface BipedRig {
  id: string;
  root: T.Group;
  body: T.Group;
  torso: T.Group;
  head: T.Group;
  head2?: T.Group;
  jaw?: T.Group;
  armUpL: T.Group;
  armLowL: T.Group;
  armUpR: T.Group;
  armLowR: T.Group;
  thighL: T.Group;
  shinL: T.Group;
  thighR: T.Group;
  shinR: T.Group;
  tail: T.Group[];
  bodyY: number;
  collapseY: number;
  twoHanded: boolean;
  clawAttack: boolean;
}

export function optimizeBipedGeometry(root: T.Group) {
  root.traverse((obj) => {
    if (!(obj instanceof T.Mesh)) return;
    const raw = obj.geometry;
    const merged = mergeVertices(raw, 1e-4);
    const col = merged.getAttribute("color");
    if (col && col.array instanceof Float32Array) {
      const u8 = new Uint8Array(col.count * 3);
      for (let i = 0; i < col.count * 3; i++) {
        u8[i] = Math.max(0, Math.min(255, Math.round(col.array[i] * 255)));
      }
      merged.setAttribute("color", new T.Uint8BufferAttribute(u8, 3, true));
    }
    raw.dispose();
    obj.geometry = merged;
  });
}

function attachHeadGeometry(
  head: T.Group,
  kind: BipedHeadKind,
  sc: number,
  pal: BipedConfig["palette"],
  rock: ReturnType<typeof sculpt>["rock"],
  rod: ReturnType<typeof sculpt>["rod"],
  eyeMat: number,
  hood?: boolean,
  helmet?: boolean,
  horns?: boolean,
) {
  const baseCol = pal.fur ?? pal.skin;
  const snoutCol = pal.snout ?? pal.skin;
  const hairCol = pal.hair;
  const ivory = 0xf0ead6;

  if (kind === "rat") {
    rock(head, baseCol, [0, 0.08 * sc, 0.02 * sc], [0.115 * sc, 0.1 * sc, 0.13 * sc], [0, 0, 0], true);
    rod(head, snoutCol, [0, 0.05 * sc, 0.1 * sc], [0, 0.02 * sc, 0.25 * sc], 0.068 * sc, 0.028 * sc, 6);
    rock(head, 0xd88c8e, [0, 0.024 * sc, 0.26 * sc], [0.022 * sc, 0.018 * sc, 0.018 * sc], [0, 0, 0], true);
    for (const s of SIDES) {
      rock(head, 0xc88a88, [s * 0.09 * sc, 0.16 * sc, -0.02 * sc], [0.055 * sc, 0.068 * sc, 0.024 * sc], [0, s * 0.25, -s * 0.3], true);
      rock(head, eyeMat, [s * 0.056 * sc, 0.1 * sc, 0.11 * sc], [0.02 * sc, 0.018 * sc, 0.016 * sc], [0, 0, 0], true);
      rod(head, 0xe8dd96, [s * 0.02 * sc, 0.01 * sc, 0.22 * sc], [s * 0.018 * sc, -0.042 * sc, 0.23 * sc], 0.01 * sc, 0.004 * sc, 4);
    }
  } else if (kind === "wolf" || kind === "gnoll") {
    rock(head, baseCol, [0, 0.1 * sc, 0.01 * sc], [0.135 * sc, 0.12 * sc, 0.145 * sc], [0, 0, 0], true);
    rod(head, snoutCol, [0, 0.06 * sc, 0.1 * sc], [0, 0.045 * sc, 0.25 * sc], 0.075 * sc, 0.046 * sc, 6);
    rock(head, 0x1e1818, [0, 0.06 * sc, 0.26 * sc], [0.028 * sc, 0.022 * sc, 0.022 * sc], [0, 0, 0], true);
    if (kind === "gnoll") {
      rock(head, hairCol, [0, 0.17 * sc, -0.05 * sc], [0.05 * sc, 0.09 * sc, 0.16 * sc], [-0.25, 0, 0], true);
    }
    for (const s of SIDES) {
      rod(head, baseCol, [s * 0.09 * sc, 0.16 * sc, -0.01 * sc], [s * 0.115 * sc, 0.29 * sc, -0.03 * sc], 0.036 * sc, 0.008 * sc, 5);
      rock(head, eyeMat, [s * 0.062 * sc, 0.12 * sc, 0.12 * sc], [0.02 * sc, 0.016 * sc, 0.014 * sc], [0, 0, 0], true);
      rod(head, ivory, [s * 0.036 * sc, 0.02 * sc, 0.21 * sc], [s * 0.034 * sc, -0.03 * sc, 0.22 * sc], 0.012 * sc, 0.004 * sc, 4);
    }
  } else if (kind === "boar") {
    rock(head, baseCol, [0, 0.1 * sc, 0.02 * sc], [0.155 * sc, 0.135 * sc, 0.16 * sc], [0, 0, 0], true);
    rod(head, snoutCol, [0, 0.055 * sc, 0.12 * sc], [0, 0.045 * sc, 0.25 * sc], 0.08 * sc, 0.062 * sc, 7);
    rock(head, hairCol, [0, 0.19 * sc, -0.04 * sc], [0.06 * sc, 0.08 * sc, 0.18 * sc], [-0.2, 0, 0], true);
    for (const s of SIDES) {
      rod(head, baseCol, [s * 0.11 * sc, 0.17 * sc, -0.02 * sc], [s * 0.14 * sc, 0.26 * sc, -0.04 * sc], 0.038 * sc, 0.012 * sc, 5);
      rod(head, ivory, [s * 0.068 * sc, 0.025 * sc, 0.18 * sc], [s * 0.135 * sc, 0.115 * sc, 0.25 * sc], 0.022 * sc, 0.006 * sc, 5);
      rock(head, eyeMat, [s * 0.08 * sc, 0.125 * sc, 0.12 * sc], [0.02 * sc, 0.016 * sc, 0.014 * sc], [0, 0, 0], true);
    }
  } else if (kind === "bear") {
    rock(head, baseCol, [0, 0.11 * sc, 0.01 * sc], [0.165 * sc, 0.145 * sc, 0.16 * sc], [0, 0, 0], true);
    rod(head, snoutCol, [0, 0.065 * sc, 0.11 * sc], [0, 0.05 * sc, 0.23 * sc], 0.082 * sc, 0.058 * sc, 7);
    rock(head, 0x1c1616, [0, 0.065 * sc, 0.24 * sc], [0.034 * sc, 0.024 * sc, 0.022 * sc], [0, 0, 0], true);
    for (const s of SIDES) {
      rock(head, baseCol, [s * 0.115 * sc, 0.21 * sc, -0.02 * sc], [0.048 * sc, 0.048 * sc, 0.03 * sc], [0, 0, 0], true);
      rock(head, eyeMat, [s * 0.072 * sc, 0.13 * sc, 0.13 * sc], [0.018 * sc, 0.016 * sc, 0.014 * sc], [0, 0, 0], true);
    }
  } else if (kind === "tiger") {
    rock(head, baseCol, [0, 0.105 * sc, 0.01 * sc], [0.155 * sc, 0.13 * sc, 0.145 * sc], [0, 0, 0], true);
    rod(head, snoutCol, [0, 0.065 * sc, 0.1 * sc], [0, 0.055 * sc, 0.21 * sc], 0.078 * sc, 0.056 * sc, 7);
    if (pal.stripe !== undefined) {
      for (const s of SIDES) {
        rock(head, pal.stripe, [s * 0.12 * sc, 0.11 * sc, 0.05 * sc], [0.04 * sc, 0.02 * sc, 0.07 * sc], [0, 0, 0], true);
      }
      rock(head, pal.stripe, [0, 0.17 * sc, 0.06 * sc], [0.07 * sc, 0.02 * sc, 0.06 * sc], [0, 0, 0], true);
    }
    for (const s of SIDES) {
      rock(head, baseCol, [s * 0.1 * sc, 0.19 * sc, -0.02 * sc], [0.042 * sc, 0.046 * sc, 0.028 * sc], [0, 0, 0], true);
      rock(head, eyeMat, [s * 0.068 * sc, 0.12 * sc, 0.125 * sc], [0.022 * sc, 0.016 * sc, 0.014 * sc], [0, 0, 0], true);
      rod(head, ivory, [s * 0.042 * sc, 0.03 * sc, 0.19 * sc], [s * 0.04 * sc, -0.022 * sc, 0.2 * sc], 0.013 * sc, 0.004 * sc, 4);
    }
  } else if (kind === "lizard") {
    rock(head, baseCol, [0, 0.1 * sc, 0.02 * sc], [0.125 * sc, 0.1 * sc, 0.15 * sc], [0, 0, 0], true);
    rod(head, snoutCol, [0, 0.07 * sc, 0.12 * sc], [0, 0.055 * sc, 0.25 * sc], 0.075 * sc, 0.044 * sc, 6);
    for (let c = 0; c < 3; c++) {
      rod(head, hairCol, [0, (0.16 - c * 0.03) * sc, (-0.01 - c * 0.06) * sc], [0, (0.24 - c * 0.03) * sc, (-0.07 - c * 0.06) * sc], 0.024 * sc, 0.007 * sc, 4);
    }
    for (const s of SIDES) {
      rock(head, eyeMat, [s * 0.068 * sc, 0.12 * sc, 0.11 * sc], [0.022 * sc, 0.016 * sc, 0.014 * sc], [0, 0, 0], true);
    }
  } else {
    // human / elf / dwarf / goblin / giant / ogre / ettin
    const headW = kind === "ogre" || kind === "giant" ? 0.145 * sc : 0.12 * sc;
    const headH = kind === "goblin" ? 0.115 * sc : 0.135 * sc;
    rock(head, pal.skin, [0, 0.105 * sc, 0.01 * sc], [headW, headH, 0.125 * sc], [0, 0, 0], true);
    if (kind === "dwarf") {
      rock(head, hairCol, [0, -0.02 * sc, 0.09 * sc], [0.115 * sc, 0.11 * sc, 0.07 * sc], [0, 0, 0], true);
    }
    if (kind === "goblin" || kind === "elf") {
      for (const s of SIDES) {
        rod(head, pal.skin, [s * headW * 0.9, 0.11 * sc, 0], [s * (headW + (kind === "goblin" ? 0.11 : 0.065) * sc), 0.16 * sc, -0.04 * sc], 0.026 * sc, 0.007 * sc, 4);
      }
    }
    if (helmet) {
      rock(head, pal.armor, [0, 0.15 * sc, 0], [headW * 1.15, 0.11 * sc, 0.14 * sc], [0, 0, 0], true);
      rock(head, pal.trim, [0, 0.22 * sc, 0.01 * sc], [0.035 * sc, 0.055 * sc, 0.14 * sc], [0, 0, 0], true);
    } else if (hood) {
      rock(head, pal.cloak ?? pal.tunic, [0, 0.135 * sc, -0.025 * sc], [headW * 1.24, 0.155 * sc, 0.155 * sc], [0, 0, 0], true);
      rod(head, pal.cloak ?? pal.tunic, [0, 0.16 * sc, -0.1 * sc], [0, 0.04 * sc, -0.22 * sc], 0.08 * sc, 0.025 * sc, 5);
    } else {
      rock(head, hairCol, [0, 0.145 * sc, -0.03 * sc], [headW * 1.12, 0.125 * sc, 0.135 * sc], [0, 0, 0], true);
    }
    if (horns) {
      for (const s of SIDES) {
        rod(head, ivory, [s * 0.08 * sc, 0.2 * sc, 0.04 * sc], [s * 0.12 * sc, 0.31 * sc, 0.09 * sc], 0.024 * sc, 0.006 * sc, 5);
      }
    }
    for (const s of SIDES) {
      rock(head, eyeMat, [s * 0.05 * sc, 0.115 * sc, 0.122 * sc], [0.019 * sc, 0.014 * sc, 0.012 * sc], [0, 0, 0], true);
    }
  }
}

export function buildBiped(cfg: BipedConfig): BipedRig {
  const brush = sculpt();
  const { rock, rod, lit, finish } = brush;
  const sc = cfg.scale;
  const pal = cfg.palette;
  const bodyCol = pal.fur ?? pal.skin;
  const eyeMat = lit(pal.eye);

  const widthMul =
    cfg.build === "lean"
      ? 0.88
      : cfg.build === "hunched"
        ? 0.96
        : cfg.build === "bulky"
          ? 1.16
          : cfg.build === "hulking"
            ? 1.32
            : 1.0;

  const root = new T.Group();
  root.name = "Root";

  const legLen = 0.48 * sc;
  const bodyY = legLen + 0.04 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);

  // Pelvis / belt
  rock(body, pal.tunic, [0, 0, 0], [0.19 * sc * widthMul, 0.11 * sc, 0.14 * sc * widthMul], [0, 0, 0], true);
  rock(body, pal.trim, [0, 0.04 * sc, 0], [0.2 * sc * widthMul, 0.04 * sc, 0.15 * sc * widthMul], [0, 0, 0], true);

  // Upper Torso
  const torso = joint(body, "Torso", [0, 0.07 * sc, 0]);
  const torsoH = 0.44 * sc;
  const hunchZ = cfg.build === "hunched" || cfg.build === "hulking" ? 0.07 * sc : 0.02 * sc;
  rod(torso, pal.tunic, [0, 0, 0], [0, torsoH, hunchZ], 0.18 * sc * widthMul, 0.22 * sc * widthMul, 7);
  // Chest armor / vest / musculature
  rock(torso, pal.armor, [0, torsoH * 0.56, hunchZ * 0.65 + 0.02 * sc], [0.22 * sc * widthMul, 0.19 * sc, 0.16 * sc * widthMul], [0, 0, 0], true);
  // Shoulder pads / fur ruff
  for (const s of SIDES) {
    rock(torso, pal.armor, [s * 0.25 * sc * widthMul, torsoH * 0.84, hunchZ], [0.095 * sc * widthMul, 0.08 * sc, 0.095 * sc * widthMul], [0, 0, -s * 0.25], true);
  }
  if (cfg.cloak) {
    rock(torso, pal.cloak ?? pal.tunic, [0, torsoH * 0.34, -0.15 * sc], [0.22 * sc * widthMul, 0.38 * sc, 0.036 * sc], [0.18, 0, 0], true);
  }
  if (pal.stripe !== undefined && pal.fur !== undefined) {
    for (let i = 0; i < 2; i++) {
      rock(torso, pal.stripe, [0, torsoH * (0.35 + i * 0.3), -0.13 * sc], [0.16 * sc * widthMul, 0.025 * sc, 0.04 * sc], [0, 0, 0], true);
    }
  }

  // Head(s)
  let head: T.Group;
  let head2: T.Group | undefined;
  if (cfg.headKind === "ettin") {
    head = joint(torso, "HeadL", [0.12 * sc * widthMul, torsoH + 0.05 * sc, hunchZ + 0.02 * sc]);
    head2 = joint(torso, "HeadR", [-0.12 * sc * widthMul, torsoH + 0.05 * sc, hunchZ + 0.02 * sc]);
    attachHeadGeometry(head, "ogre", sc * 0.9, pal, rock, rod, eyeMat, cfg.hood, cfg.helmet, cfg.horns);
    attachHeadGeometry(head2, "ogre", sc * 0.9, pal, rock, rod, eyeMat, cfg.hood, cfg.helmet, cfg.horns);
  } else {
    head = joint(torso, "Head", [0, torsoH + 0.05 * sc, hunchZ + 0.02 * sc]);
    attachHeadGeometry(head, cfg.headKind, sc, pal, rock, rod, eyeMat, cfg.hood, cfg.helmet, cfg.horns);
  }

  // Arms + Weapons
  const armR = 0.062 * sc * Math.sqrt(widthMul);
  const armUpL = joint(torso, "ArmUpL", [0.27 * sc * widthMul, torsoH * 0.84, hunchZ]);
  rod(armUpL, bodyCol, [0, 0, 0], [0.04 * sc, -0.22 * sc, 0.04 * sc], armR * 1.1, armR * 0.9, 6);
  const armLowL = joint(armUpL, "ArmLowL", [0.04 * sc, -0.22 * sc, 0.04 * sc]);
  rod(armLowL, bodyCol, [0, 0, 0], [0, -0.2 * sc, 0.14 * sc], armR * 0.9, armR * 0.72, 6);

  const armUpR = joint(torso, "ArmUpR", [-0.27 * sc * widthMul, torsoH * 0.84, hunchZ]);
  rod(armUpR, bodyCol, [0, 0, 0], [-0.04 * sc, -0.22 * sc, 0.04 * sc], armR * 1.1, armR * 0.9, 6);
  const armLowR = joint(armUpR, "ArmLowR", [-0.04 * sc, -0.22 * sc, 0.04 * sc]);
  rod(armLowR, bodyCol, [0, 0, 0], [0, -0.2 * sc, 0.14 * sc], armR * 0.9, armR * 0.72, 6);

  // Offhand (left)
  if (cfg.offhandLeft === "buckler" || cfg.offhandLeft === "shield") {
    const sh = cfg.offhandLeft === "shield" ? 0.22 * sc : 0.13 * sc;
    rock(armLowL, pal.armor, [0.06 * sc, -0.18 * sc, 0.16 * sc], [0.038 * sc, sh, sh * 0.88], [0, 0.35, 0], true);
    rock(armLowL, pal.trim, [0.08 * sc, -0.18 * sc, 0.17 * sc], [0.028 * sc, sh * 0.35, sh * 0.35], [0, 0.35, 0], true);
  } else if (cfg.offhandLeft === "claw") {
    for (const dx of [-0.025, 0, 0.025]) {
      rod(armLowL, 0xe8e2d0, [dx * sc, -0.2 * sc, 0.14 * sc], [dx * sc, -0.25 * sc, 0.26 * sc], 0.012 * sc, 0.004 * sc, 4);
    }
  } else if (cfg.offhandLeft === "dagger") {
    rod(armLowL, pal.weapon, [0, -0.2 * sc, 0.14 * sc], [0, -0.14 * sc, 0.42 * sc], 0.02 * sc, 0.005 * sc, 5);
  }

  // Right weapon
  const wCol = pal.weapon;
  const wtCol = pal.weaponTrim;
  if (cfg.weaponRight === "rapier") {
    rock(armLowR, wtCol, [0, -0.2 * sc, 0.18 * sc], [0.048 * sc, 0.052 * sc, 0.048 * sc], [0, 0, 0], true);
    rod(armLowR, wCol, [0, -0.2 * sc, 0.18 * sc], [0, -0.06 * sc, 0.86 * sc], 0.018 * sc, 0.005 * sc, 5);
  } else if (cfg.weaponRight === "longsword") {
    rock(armLowR, wtCol, [0, -0.2 * sc, 0.18 * sc], [0.1 * sc, 0.022 * sc, 0.026 * sc], [0, 0, 0], true);
    rod(armLowR, wCol, [0, -0.2 * sc, 0.18 * sc], [0, 0.16 * sc, 0.72 * sc], 0.032 * sc, 0.012 * sc, 4);
  } else if (cfg.weaponRight === "battleaxe" || cfg.weaponRight === "greataxe") {
    const len = cfg.weaponRight === "greataxe" ? 0.92 * sc : 0.64 * sc;
    rod(armLowR, wtCol, [0, -0.24 * sc, 0.08 * sc], [0, 0.24 * sc, len], 0.026 * sc, 0.024 * sc, 6);
    rock(armLowR, wCol, [0, 0.18 * sc, len * 0.86], [0.028 * sc, 0.17 * sc, 0.14 * sc], [0.35, 0, 0], true);
    if (cfg.weaponRight === "greataxe") {
      rock(armLowR, wCol, [0, 0.26 * sc, len * 0.86], [0.028 * sc, 0.17 * sc, 0.14 * sc], [-0.35, 0, 0], true);
    }
  } else if (cfg.weaponRight === "glaive" || cfg.weaponRight === "spear") {
    const len = 1.08 * sc;
    rod(armLowR, wtCol, [0, -0.32 * sc, -0.18 * sc], [0, 0.28 * sc, len * 0.85], 0.022 * sc, 0.02 * sc, 6);
    rod(armLowR, wCol, [0, 0.28 * sc, len * 0.85], [0, 0.42 * sc, len * 1.18], 0.044 * sc, 0.008 * sc, 4);
  } else if (cfg.weaponRight === "club" || cfg.weaponRight === "morningstar") {
    rod(armLowR, wtCol, [0, -0.22 * sc, 0.12 * sc], [0, 0.18 * sc, 0.68 * sc], 0.026 * sc, 0.056 * sc, 6);
    if (cfg.weaponRight === "morningstar") {
      rock(armLowR, wCol, [0, 0.18 * sc, 0.68 * sc], [0.08 * sc, 0.08 * sc, 0.08 * sc], [0, 0, 0], true);
    }
  } else if (cfg.weaponRight === "staff") {
    rod(armLowR, wtCol, [0, -0.44 * sc, 0.12 * sc], [0, 0.56 * sc, 0.36 * sc], 0.022 * sc, 0.02 * sc, 6);
    rock(armLowR, eyeMat, [0, 0.62 * sc, 0.38 * sc], [0.055 * sc, 0.07 * sc, 0.055 * sc], [0, 0, 0], true);
  } else {
    // claw
    for (const dx of [-0.025, 0, 0.025]) {
      rod(armLowR, 0xe8e2d0, [dx * sc, -0.2 * sc, 0.14 * sc], [dx * sc, -0.25 * sc, 0.28 * sc], 0.014 * sc, 0.004 * sc, 4);
    }
  }

  // Legs
  const legR = 0.072 * sc * Math.sqrt(widthMul);
  const thighL = joint(body, "ThighL", [0.11 * sc * widthMul, -0.04 * sc, 0]);
  rod(thighL, pal.tunic, [0, 0, 0], [0, -0.24 * sc, 0.02 * sc], legR * 1.12, legR * 0.88, 6);
  const shinL = joint(thighL, "ShinL", [0, -0.24 * sc, 0.02 * sc]);
  rod(shinL, pal.armor, [0, 0, 0], [0, -0.23 * sc, -0.02 * sc], legR * 0.86, legR * 0.72, 6);
  rock(shinL, pal.trim, [0, -0.24 * sc, 0.04 * sc], [legR * 0.98, 0.042 * sc, legR * 1.5], [0, 0, 0], true);

  const thighR = joint(body, "ThighR", [-0.11 * sc * widthMul, -0.04 * sc, 0]);
  rod(thighR, pal.tunic, [0, 0, 0], [0, -0.24 * sc, 0.02 * sc], legR * 1.12, legR * 0.88, 6);
  const shinR = joint(thighR, "ShinR", [0, -0.24 * sc, 0.02 * sc]);
  rod(shinR, pal.armor, [0, 0, 0], [0, -0.23 * sc, -0.02 * sc], legR * 0.86, legR * 0.72, 6);
  rock(shinR, pal.trim, [0, -0.24 * sc, 0.04 * sc], [legR * 0.98, 0.042 * sc, legR * 1.5], [0, 0, 0], true);

  // Tail (for hybrids / lizardfolk)
  const tail: T.Group[] = [];
  if (cfg.tail !== "none") {
    const tailCol = cfg.tail === "rat" ? 0xb48482 : bodyCol;
    const segs = cfg.tail === "boar" ? 1 : 2;
    const len = cfg.tail === "rat" || cfg.tail === "lizard" || cfg.tail === "tiger" ? 0.28 * sc : cfg.tail === "wolf" ? 0.2 * sc : 0.12 * sc;
    const rad = cfg.tail === "wolf" ? 0.068 * sc : cfg.tail === "lizard" ? 0.075 * sc : 0.032 * sc;
    let tp = body;
    for (let i = 0; i < segs; i++) {
      const seg = joint(tp, `Tail${i}`, i === 0 ? [0, -0.02 * sc, -0.12 * sc] : [0, -0.05 * sc, -len * 0.92]);
      rod(seg, tailCol, [0, 0, 0], [0, -0.05 * sc, -len], rad * (1 - i * 0.3), rad * (0.65 - i * 0.25), 5);
      tail.push(seg);
      tp = seg;
    }
  }

  finish();
  optimizeBipedGeometry(root);

  return {
    id: cfg.id,
    root,
    body,
    torso,
    head,
    head2,
    armUpL,
    armLowL,
    armUpR,
    armLowR,
    thighL,
    shinL,
    thighR,
    shinR,
    tail,
    bodyY,
    collapseY: 0.14 * sc,
    twoHanded: cfg.weaponRight === "greataxe" || cfg.weaponRight === "glaive",
    clawAttack: cfg.weaponRight === "claw",
  };
}

export function animateBiped(rig: BipedRig, impactCueMs: number): T.AnimationClip[] {
  const { sin, PI } = Math;
  const smooth = (v: number) => T.MathUtils.smoothstep(v, 0, 1);

  function pose(name: string, t: number) {
    const idle = name === "Idle";
    const walk = name === "Walk";
    const attack = name === "Attack";
    const hit = name === "Hit";
    const death = name === "Death";

    const u = idle || walk ? t * 2 * PI : 0;
    const bell = (a: number, b: number, c: number) =>
      smooth((t - a) / (b - a)) * smooth((c - t) / (c - b));

    const load = attack ? bell(0, 0.25, 0.46) : 0;
    const strike = attack ? bell(0.24, 0.5, 0.84) : 0;
    const flinch = hit ? bell(0, 0.28, 1.0) : 0;
    const fall = death ? smooth((t - 0.1) / 0.78) : 0;

    const bob = idle ? 0.018 * sin(u) : walk ? Math.abs(sin(u)) * 0.04 : 0;
    rig.body.position.set(
      0,
      rig.bodyY + bob - 0.04 * flinch - fall * (rig.bodyY - rig.collapseY),
      0.32 * strike - 0.1 * load - 0.1 * flinch,
    );
    rig.body.rotation.set(
      (walk ? 0.08 : 0) - 0.14 * load + 0.24 * strike - 0.18 * flinch + 1.48 * fall,
      walk ? 0.06 * sin(u) : -0.24 * load + 0.28 * strike,
      flinch * 0.14 + 0.12 * fall,
    );
    rig.body.scale.set(1 + fall * 0.08, 1, 1 - fall * 0.36);

    rig.torso.rotation.set(-0.12 * load + 0.22 * strike + 0.04 * sin(u) * (1 - fall), -0.18 * load + 0.24 * strike, 0);
    rig.head.rotation.set(-0.08 * load + 0.1 * strike - 0.15 * flinch - 0.3 * fall, 0.1 * sin(u) * (1 - fall), 0);
    if (rig.head2) {
      rig.head2.rotation.set(-0.08 * load + 0.1 * strike - 0.15 * flinch - 0.3 * fall, -0.12 * sin(u) * (1 - fall), 0);
    }

    const legSwing = walk ? 0.52 * sin(u) : 0;
    rig.thighL.rotation.set(legSwing - 0.16 * strike + 0.15 * fall, 0, 0.12 * fall);
    rig.shinL.rotation.set(Math.max(0, -legSwing) * 0.65 + 0.08 * fall, 0, 0);
    rig.thighR.rotation.set(-legSwing + 0.22 * strike - 0.12 * load + 0.12 * fall, 0, -0.12 * fall);
    rig.shinR.rotation.set(Math.max(0, legSwing) * 0.65 + 0.08 * fall, 0, 0);

    const armWalk = walk ? 0.42 * sin(u) : 0;
    rig.armUpR.rotation.set(
      armWalk - 1.45 * load - 0.88 * strike - 0.25 * flinch - 0.4 * fall,
      0,
      -0.16 - 0.22 * load - 0.45 * fall,
    );
    rig.armLowR.rotation.set(-0.35 - 0.45 * load + 0.35 * strike, 0, 0);

    const leftAtk = rig.clawAttack || rig.twoHanded ? -1.1 * load - 1.05 * strike : 0.2 * load - 0.25 * strike;
    rig.armUpL.rotation.set(-armWalk + leftAtk - 0.25 * flinch - 0.35 * fall, 0, 0.16 + 0.45 * fall);
    rig.armLowL.rotation.set(-0.32 + (rig.clawAttack ? -0.3 * load + 0.2 * strike : 0), 0, 0);

    for (let i = 0; i < rig.tail.length; i++) {
      rig.tail[i].rotation.set(0.08 * sin(u - i * 0.7) * (1 - fall) - 0.2 * fall, (walk ? 0.28 : 0.14) * sin(u - i * 0.8) * (1 - fall), 0);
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
    Walk: 1.04,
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
