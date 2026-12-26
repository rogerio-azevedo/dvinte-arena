import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import * as T from "three";
import { exportGlb } from "../../../scripts/tokens/export";
import { sculpt, joint } from "../forja/sculpt";
import { optimizeBipedGeometry } from "../lote11/biped";
import { bakeUndeadClips } from "../lote17/undead";
import { BESTIARIO_LOTE37_TOKENS } from "../../../lib/minis/bestiario-lote37";

const OUT_DIR = resolve(process.cwd(), "public/minis/tokens/monsters");
const MANIFEST_PATH = resolve(process.cwd(), "assets/monsters/lote37/manifest.json");
const SIDES = [-1, 1] as const;
const { sin, PI } = Math;
const smooth = (v: number) => T.MathUtils.smoothstep(v, 0, 1);
const bell = (t: number, a: number, b: number, c: number) =>
  smooth((t - a) / (b - a)) * smooth((c - t) / (c - b));

function groundRoot(root: T.Group) {
  root.updateMatrixWorld(true);
  const box = new T.Box3().setFromObject(root, true);
  if (Number.isFinite(box.min.y)) {
    for (const c of root.children) c.position.y -= box.min.y;
  }
}

function bakeClips(root: T.Group, pose: (name: string, t: number) => void, impactCueMs: number) {
  return bakeUndeadClips(root, pose, {
    Idle: 2.05,
    Walk: 0.94,
    Attack: Number(Math.max(0.82, (impactCueMs / 1000) * 2).toFixed(3)),
    Hit: 0.56,
    Death: 1.06,
  });
}

interface WarriorStyle {
  skin: number;
  hair: number;
  armor: number;
  tunic: number;
  trim: number;
  boots: number;
  blade: number;
  eyeGlow?: number;
  weapon: "longsword" | "rapier" | "longspear" | "trident";
  shield: "kite" | "buckler" | "round" | "none";
  build: "slender" | "standard" | "compact";
  headFeature: "elf" | "gnome" | "halfling" | "helm" | "locathah" | "maenad" | "merfolk" | "xeph" | "dromite" | "aasimar";
  merfolkTail?: boolean;
  cloakCol?: number;
}

function buildWarrior(style: WarriorStyle, impactCueMs: number) {
  const { rock, rod, box, loop, lit, finish } = sculpt();
  const eyeCol = style.eyeGlow ? lit(style.eyeGlow) : 0x1a1514;
  const isCompact = style.build === "compact";
  const isSlender = style.build === "slender";
  const torsoW = isCompact ? 0.29 : isSlender ? 0.27 : 0.31;
  const torsoH = isCompact ? 0.3 : 0.36;
  const legLen = isCompact ? 0.34 : 0.44;
  const bodyY = style.merfolkTail ? 0.44 : legLen + 0.04;

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, bodyY, 0]);

  const legs: { s: -1 | 1; leg: T.Group }[] = [];
  let merTail: T.Group | null = null;

  if (style.merfolkTail) {
    // Coiled iridescent turquoise fish tail with flared translucent-toned fluke!
    const scale = 0x22998e;
    const fin = 0x4dd6c4;
    const darkScale = 0x155c57;
    merTail = joint(body, "MerTail", [0, -0.02, 0]);
    rod(merTail, scale, [0, 0, 0], [0, -0.22, -0.04], 0.145, 0.11, 8);
    rod(merTail, scale, [0, -0.22, -0.04], [0, -0.38, -0.18], 0.11, 0.075, 8);
    rod(merTail, darkScale, [0, -0.38, -0.18], [0, -0.4, -0.4], 0.075, 0.042, 7);
    // Flared mermaid tail fluke
    for (const s of SIDES) {
      rock(merTail, fin, [s * 0.12, -0.38, -0.5], [0.14, 0.022, 0.14], [0.22, s * -0.28, s * 0.15], true);
    }
    // Fin ridge along tail spine
    rod(merTail, fin, [0, -0.14, -0.14], [0, -0.34, -0.34], 0.03, 0.015, 5);
  } else {
    for (const s of SIDES) {
      const leg = joint(body, s < 0 ? "LegR" : "LegL", [s * (torsoW * 0.34), -0.02, 0]);
      rod(leg, style.tunic, [0, 0, 0], [0, -legLen * 0.5, 0], 0.056, 0.046, 6);
      rod(leg, style.boots, [0, -legLen * 0.5, 0], [0, -legLen, 0], 0.046, 0.04, 6);
      box(leg, style.boots, [0, -legLen - 0.01, 0.038], [0.085, 0.05, 0.135], [0, 0, 0], 0.018);
      legs.push({ s, leg });
    }
  }

  const torso = joint(body, "Torso", [0, 0.02, 0]);
  box(torso, style.armor, [0, torsoH * 0.52, 0], [torsoW, torsoH, 0.19], [0, 0, 0], 0.036);
  box(torso, style.tunic, [0, 0.0, 0], [torsoW * 1.04, 0.1, 0.21], [0, 0, 0], 0.022);
  box(torso, style.trim, [0, 0.03, 0.11], [0.085, 0.06, 0.022], [0, 0, 0], 0.008); // belt buckle
  if (style.cloakCol) {
    box(torso, style.cloakCol, [0, torsoH * 0.35, -0.13], [torsoW * 1.05, torsoH * 1.15, 0.045], [0.14, 0, 0], 0.016);
  }
  for (const s of SIDES) {
    rock(torso, style.trim, [s * (torsoW * 0.62), torsoH * 0.88, 0], [0.078, 0.06, 0.088], [0, 0, s * -0.22], true);
  }
  // Maenad glowing crystal ridges on chest/shoulders
  if (style.headFeature === "maenad") {
    const crys = lit(0xc76bff);
    for (const s of SIDES) {
      rod(torso, crys, [s * 0.15, torsoH * 0.9, 0.02], [s * 0.24, torsoH * 1.12, -0.02], 0.028, 0.006, 5);
    }
    rock(torso, crys, [0, torsoH * 0.62, 0.105], [0.045, 0.06, 0.025], [0, 0, 0], true);
  }
  // Aasimar radiant tabard stripe
  if (style.headFeature === "aasimar") {
    box(torso, style.tunic, [0, torsoH * 0.42, 0.1], [0.11, torsoH * 0.9, 0.02], [0, 0, 0], 0.006);
  }

  const head = joint(torso, "Head", [0, torsoH + 0.03, 0.01]);
  const hr = isCompact ? 0.105 : 0.095;
  rock(head, style.skin, [0, hr, 0], [hr, hr * 1.08, hr], [0, 0, 0], true);
  for (const s of SIDES) {
    rock(head, eyeCol, [s * hr * 0.4, hr * 1.08, hr * 0.94], [0.018, 0.016, 0.013], [0, 0, 0], true);
  }

  // Distinct racial headgear & cranial anatomy
  if (style.headFeature === "elf") {
    rock(head, style.hair, [0, hr * 1.32, -0.02], [hr * 1.06, hr * 0.78, hr * 1.05], [0, 0, 0], true);
    rock(head, style.hair, [0, hr * 0.35, -hr * 0.95], [hr * 0.9, hr * 1.35, 0.045], [0.12, 0, 0], true);
    loop(head, style.trim, [0, hr * 1.48, 0.01], hr * 1.02, 0.014, [PI / 2, 0, 0], 14); // silver circlet
    for (const s of SIDES) rod(head, style.skin, [s * hr * 0.9, hr * 1.0, 0], [s * hr * 1.75, hr * 1.35, -0.05], 0.022, 0.004, 4);
  } else if (style.headFeature === "gnome") {
    // Pointed gnome helm-cap + gleaming brass goggles + neat goatee
    rod(head, style.tunic, [0, hr * 1.35, -0.01], [0, hr * 2.55, -0.07], hr * 1.1, 0.02, 7);
    for (const s of SIDES) {
      loop(head, style.trim, [s * 0.045, hr * 1.5, hr * 0.92], 0.028, 0.009, [0, 0, 0], 10);
      rock(head, lit(0x66e6ff), [s * 0.045, hr * 1.5, hr * 0.94], [0.02, 0.02, 0.01], [0, 0, 0], true);
    }
    rod(head, style.hair, [0, hr * 0.25, hr * 0.8], [0, -0.07, hr * 0.85], 0.045, 0.018, 6);
  } else if (style.headFeature === "halfling") {
    rock(head, style.hair, [0, hr * 1.42, -0.02], [hr * 1.15, hr * 0.82, hr * 1.12], [0, 0, 0], true);
    for (const s of SIDES) rock(head, style.skin, [s * hr * 0.96, hr * 1.0, 0], [0.025, 0.032, 0.018], [0, 0, 0], true);
  } else if (style.headFeature === "helm") {
    rock(head, style.armor, [0, hr * 1.4, -0.01], [hr * 1.18, hr * 0.85, hr * 1.18], [0, 0, 0], true);
    box(head, style.trim, [0, hr * 1.1, hr * 1.08], [0.026, 0.085, 0.02], [0, 0, 0], 0.005); // nasal guard
    rod(head, style.tunic, [0, hr * 2.05, 0.02], [0, hr * 2.55, -0.14], 0.032, 0.014, 5); // crest plume
  } else if (style.headFeature === "locathah") {
    // Aquatic dorsal head fin crest + cheek gill frills!
    for (let fi = 0; fi < 4; fi++) {
      rod(head, style.trim, [0, hr * 1.7 - fi * 0.02, 0.04 - fi * 0.05], [0, hr * 2.55 - fi * 0.05, -0.05 - fi * 0.06], 0.024, 0.006, 5);
    }
    for (const s of SIDES) {
      rock(head, style.trim, [s * hr * 1.15, hr * 0.78, -0.01], [0.045, 0.068, 0.022], [0, s * -0.4, s * 0.25], true);
    }
  } else if (style.headFeature === "maenad") {
    rock(head, style.hair, [0, hr * 1.35, -0.03], [hr * 1.08, hr * 0.82, hr * 1.08], [0, 0, 0], true);
    rock(head, lit(0xd980ff), [0, hr * 1.68, hr * 0.82], [0.032, 0.048, 0.026], [0, 0, 0], true); // brow crystal
  } else if (style.headFeature === "merfolk") {
    rock(head, style.hair, [0, hr * 1.3, -0.03], [hr * 1.14, hr * 0.86, hr * 1.14], [0, 0, 0], true);
    rock(head, style.hair, [0, hr * 0.3, -hr * 1.0], [hr * 1.0, hr * 1.25, 0.05], [0.22, 0, 0], true);
    loop(head, style.trim, [0, hr * 1.5, 0], hr * 1.02, 0.016, [PI / 2, 0, 0], 14);
  } else if (style.headFeature === "xeph") {
    rock(head, style.hair, [0, hr * 1.35, -0.03], [hr * 1.04, hr * 0.76, hr * 1.04], [0, 0, 0], true);
    rod(head, style.hair, [0, hr * 1.1, -hr], [0, hr * 0.1, -hr * 1.5], 0.038, 0.016, 5); // sleek ponytail
    loop(head, style.tunic, [0, hr * 1.45, 0], hr * 1.04, 0.018, [PI / 2, 0, 0], 12); // headband
  } else if (style.headFeature === "dromite") {
    // Faceted insectoid head + large glowing amber compound eyes + sweeping antennae!
    rock(head, style.armor, [0, hr * 1.3, -0.02], [hr * 1.12, hr * 0.9, hr * 1.14], [0, 0, 0], true);
    for (const s of SIDES) {
      rock(head, eyeCol, [s * hr * 0.56, hr * 1.08, hr * 0.82], [0.038, 0.044, 0.032], [0, s * 0.25, 0], true);
      rod(head, style.trim, [s * 0.04, hr * 1.75, 0.04], [s * 0.13, hr * 2.85, 0.16], 0.016, 0.005, 5);
    }
  } else if (style.headFeature === "aasimar") {
    // Luminous silver hair + subtle golden celestial halo floating right above crown!
    rock(head, style.hair, [0, hr * 1.35, -0.02], [hr * 1.1, hr * 0.84, hr * 1.1], [0, 0, 0], true);
    rock(head, style.hair, [0, hr * 0.4, -hr * 0.95], [hr * 0.95, hr * 1.15, 0.045], [0.15, 0, 0], true);
    loop(head, lit(0xffe16b), [0, hr * 2.25, -0.01], hr * 1.05, 0.016, [PI / 2, 0, 0], 18);
  }

  // Right arm + signature weapon (pointing cleanly forward so strike increases max.z!)
  const armR = joint(torso, "ArmR", [-(torsoW * 0.64), torsoH * 0.82, 0]);
  rod(armR, style.armor, [0, 0, 0], [-0.03, -0.18, 0.07], 0.044, 0.036, 6);
  rock(armR, style.skin, [-0.03, -0.19, 0.11], [0.038, 0.036, 0.042], [0, 0, 0], true);
  if (style.weapon === "longsword" || style.weapon === "rapier") {
    const slim = style.weapon === "rapier";
    rod(armR, style.trim, [-0.03, -0.19, 0.05], [-0.03, -0.19, 0.16], 0.016, 0.016, 6);
    box(armR, style.trim, [-0.03, -0.19, 0.17], [slim ? 0.09 : 0.14, 0.028, 0.026], [0, 0, 0], 0.008);
    box(armR, style.blade, [-0.03, -0.19, slim ? 0.44 : 0.41], [slim ? 0.016 : 0.038, 0.016, slim ? 0.54 : 0.46], [0, 0, 0], 0.005);
  } else if (style.weapon === "longspear" || style.weapon === "trident") {
    rod(armR, 0x6b4728, [-0.03, -0.2, -0.32], [-0.03, -0.16, 0.58], 0.018, 0.016, 6);
    if (style.weapon === "trident") {
      box(armR, style.blade, [-0.03, -0.16, 0.56], [0.16, 0.026, 0.03], [0, 0, 0], 0.008);
      for (const ti of [-1, 0, 1]) {
        rod(armR, style.blade, [-0.03 + ti * 0.065, -0.16, 0.57], [-0.03 + ti * 0.065, -0.16, 0.72 + (ti === 0 ? 0.05 : 0)], 0.015, 0.003, 5);
      }
    } else {
      rod(armR, style.blade, [-0.03, -0.16, 0.57], [-0.03, -0.15, 0.78], 0.028, 0.004, 5);
    }
  }

  // Left arm + shield
  const armL = joint(torso, "ArmL", [torsoW * 0.64, torsoH * 0.82, 0]);
  rod(armL, style.armor, [0, 0, 0], [0.03, -0.18, 0.08], 0.044, 0.036, 6);
  rock(armL, style.skin, [0.03, -0.19, 0.12], [0.036, 0.036, 0.04], [0, 0, 0], true);
  if (style.shield !== "none") {
    const shR = style.shield === "buckler" ? 0.12 : 0.175;
    const shH = style.shield === "kite" ? 0.22 : shR;
    rock(armL, style.trim, [0.08, -0.17, 0.16], [0.034, shH, shR], [0, 0.35, 0], true);
    rock(armL, style.tunic, [0.09, -0.17, 0.165], [0.03, shH * 0.76, shR * 0.76], [0, 0.35, 0], true);
    rock(armL, style.trim, [0.108, -0.17, 0.172], [0.03, 0.045, 0.045], [0, 0.35, 0], true);
  }

  if (style.headFeature === "xeph") {
    const silk = 0x09878d, ink = 0x18354a;
    head.scale.setScalar(1.34);
    rock(head,style.skin,[0,.077,.092],[.017,.02,.021]);
    for(const s of SIDES){
      rod(head,style.hair,[s*.012,.119,.088],[s*.068,.136,.062],.009,.014,5);
      rock(head,style.skin,[s*.092,.082,0],[.019,.028,.021]);
      rock(head,style.trim,[s*.098,.059,0],[.011,.016,.012]);
      rod(torso,style.trim,[s*.113,.282,.104],[0,.166,.12],.013,.007,5);
      rod(torso,ink,[s*.07,.325,.063],[s*.198,.298,.072],.052,.031,6);
      rock(torso,silk,[s*.104,.004,.083],[.053,.124,.045],[0,0,s*.248]);
    }
    for(const {leg} of legs) {
      rock(leg,ink,[0,-.123,0],[.068,.147,.074],[0,0,0],true);
      rod(leg,style.boots,[0,-.236,0],[0,-.408,0],.061,.047);
      rod(leg,style.trim,[0,-.249,0],[0,-.27,0],.066,.065);
    }
    // Swept silk scarf and basket hilt follow the torso and sword arm.
    rock(torso,silk,[0,.344,.022],[.151,.061,.125],[0,0,-.16],true);
    rod(torso,silk,[.094,.34,-.061],[.19,.228,-.267],.055,.066,6);
    rod(torso,silk,[.19,.228,-.267],[.314,.243,-.414],.066,.004,5);
    rock(torso,style.trim,[-.092,.309,.121],[.039,.042,.021]);
    rock(head,style.trim,[0,.143,.103],[.021,.029,.012]);
    for(const arm of [armR,armL]) {
      rod(arm,style.boots,[0,-.062,.024],[0,-.142,.063],.052,.044);
      rod(arm,style.trim,[0,-.128,.05],[0,-.151,.059],.049,.048);
    }
    loop(armR,style.trim,[-.03,-.18,.113],.067,.009,[0,PI/2,0],10);
    rock(armR,style.trim,[-.03,-.189,.159],[.061,.058,.025]);
    rod(armR,style.blade,[-.03,-.19,.171],[-.03,-.19,.716],.021,.002,5);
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
    const load = attack ? bell(t, 0, 0.24, 0.45) : 0;
    const strike = attack ? bell(t, 0.24, 0.5, 0.85) : 0;
    const flinch = hit ? bell(t, 0, 0.3, 1) : 0;
    const fall = death ? smooth(t / 0.85) : 0;

    body.position.set(0, bodyY * (1 - 0.68 * fall) + (walk ? Math.abs(sin(u)) * 0.025 : 0), strike * 0.32 - load * 0.08 - flinch * 0.08);
    body.rotation.set(strike * 0.14 - load * 0.15 - flinch * 0.22 + fall * 1.5, strike * 0.16 - load * 0.2, fall * 0.08);
    body.scale.set(1, 1 - 0.38 * fall, 1);
    armR.rotation.set(-load * 1.05 + strike * 0.1 - fall * 1.48 + (walk ? sin(u) * 0.32 : 0), 0, -0.06 - fall * 0.35);
    armL.rotation.set(load * 0.18 - strike * 0.22 - fall * 1.2 + (walk ? -sin(u) * 0.28 : 0), 0.22, 0.08 + fall * 0.45);
    head.rotation.set(idle ? sin(u) * 0.05 : 0, idle ? sin(u * 0.5) * 0.12 : 0, 0);
    for (const l of legs) l.leg.rotation.set(walk ? sin(u + (l.s > 0 ? 0 : PI)) * 0.44 : 0, 0, 0);
    if (merTail) merTail.rotation.set(-fall * 1.15, walk ? sin(u) * 0.36 : idle ? sin(u) * 0.14 : 0, 0);
    groundRoot(root);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

const STYLES: Record<string, WarriorStyle> = {
  "elf-1st-level-warrior": {
    skin: 0xf0d2b8, hair: 0xe8c75e, armor: 0x3b6e49, tunic: 0x244730, trim: 0xc9d4de, boots: 0x4c3524, blade: 0xdce6f0,
    weapon: "longsword", shield: "kite", build: "slender", headFeature: "elf", cloakCol: 0x2d5939,
  },
  "gnome-1st-level-warrior": {
    skin: 0xe6b898, hair: 0x8f4624, armor: 0x2f6b7a, tunic: 0x1e4752, trim: 0xd9a838, boots: 0x4d321e, blade: 0xcad6e3,
    weapon: "longsword", shield: "buckler", build: "compact", headFeature: "gnome",
  },
  "halfling-1st-level-warrior": {
    skin: 0xe5ba96, hair: 0x5c361e, armor: 0x6b4b2e, tunic: 0x4b6333, trim: 0xb89658, boots: 0x3d281a, blade: 0xc9d4de,
    weapon: "longsword", shield: "round", build: "compact", headFeature: "halfling", cloakCol: 0x465c2e,
  },
  "human-warrior": {
    skin: 0xdca984, hair: 0x3b2a1e, armor: 0x828e9c, tunic: 0x224885, trim: 0xd9a838, boots: 0x422b1c, blade: 0xd4dee8,
    weapon: "longsword", shield: "kite", build: "standard", headFeature: "helm",
  },
  locathah: {
    skin: 0x568c74, hair: 0x386655, armor: 0x9c8b68, tunic: 0x355c4c, trim: 0xd9c698, boots: 0x385e4e, blade: 0xd4e2e8,
    eyeGlow: 0xffc942, weapon: "longspear", shield: "none", build: "standard", headFeature: "locathah",
  },
  "maenad-1st-level-warrior": {
    skin: 0xe8dff0, hair: 0x2d325c, armor: 0x3b4d8c, tunic: 0x5c2d8c, trim: 0xb886e8, boots: 0x2b2d4d, blade: 0xdce6ff,
    eyeGlow: 0xd980ff, weapon: "longsword", shield: "kite", build: "slender", headFeature: "maenad",
  },
  "merfolk-1st-level-warrior": {
    skin: 0xc99672, hair: 0x246b63, armor: 0x297870, tunic: 0x1c544e, trim: 0xe8b574, boots: 0x22998e, blade: 0xd9a34a,
    weapon: "trident", shield: "none", build: "standard", headFeature: "merfolk", merfolkTail: true,
  },
  "xeph-1st-level-warrior": {
    skin: 0x7a4b36, hair: 0x1a1518, armor: 0x2d2933, tunic: 0x8f242c, trim: 0xc49442, boots: 0x221d26, blade: 0xdce6f0,
    eyeGlow: 0xffb838, weapon: "rapier", shield: "buckler", build: "slender", headFeature: "xeph",
  },
  "dromite-1st-level-warrior": {
    skin: 0x8f6234, hair: 0x5c3c1e, armor: 0x6b4722, tunic: 0x3b2918, trim: 0xd49d46, boots: 0x452e18, blade: 0xd4dee8,
    eyeGlow: 0xffb326, weapon: "longsword", shield: "round", build: "compact", headFeature: "dromite",
  },
  "aasimar-1st-level-warrior": {
    skin: 0xf7e6cf, hair: 0xe6ecf5, armor: 0xe8edf2, tunic: 0x2665b5, trim: 0xf2c94c, boots: 0x8f99a6, blade: 0xf5f8fc,
    eyeGlow: 0x66ccff, weapon: "longsword", shield: "kite", build: "standard", headFeature: "aasimar", cloakCol: 0x2665b5,
  },
};

async function main() {
  mkdirSync(OUT_DIR, { recursive: true });
  const manifest: Array<{
    id: string;
    label: string;
    size: string;
    targetHeight: number;
    url: string;
    bytes: number;
    sha256: string;
    clips: { name: string; duration: number }[];
  }> = [];

  for (const token of BESTIARIO_LOTE37_TOKENS) {
    const style = STYLES[token.id];
    if (!style) throw new Error(`Missing style for ${token.id}`);
    const { root, clips } = buildWarrior(style, token.impactCueMs ?? 445);
    const outPath = resolve(OUT_DIR, `${token.id}.glb`);
    await exportGlb(root, clips, outPath);
    const buf = readFileSync(outPath);
    const sha256 = createHash("sha256").update(buf).digest("hex");
    manifest.push({
      id: token.id,
      label: token.label,
      size: token.size,
      targetHeight: token.targetHeight,
      url: token.url,
      bytes: buf.length,
      sha256,
      clips: clips.map((c) => ({ name: c.name, duration: Number(c.duration.toFixed(4)) })),
    });
    console.log(`Built ${token.id}.glb (${buf.length} bytes)`);
  }

  writeFileSync(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(`Manifest written: ${MANIFEST_PATH} (${manifest.length} entries)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
