import * as T from "three";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { TRANSFORMATION_TOKENS } from "../../../lib/minis/transformacoes";
import { exportGlb } from "../../../scripts/tokens/export";
import { sculpt, joint, type Point } from "../forja/sculpt";
import { animate } from "./motion";

const ink = 0x211b2e,
  bone = 0xffefc3,
  nail = 0x302137,
  mouth = 0x501e30;
const sides = [-1, 1];
function creature(id: string) {
  const war = id === "war-troll",
    troll = id === "cave-troll" || war,
    dino = id === "fleshraker-dino";
  const { rock, box, rod, curl, lit, finish } = sculpt();
  const skin = war ? 0x769136 : troll ? 0x83789c : dino ? 0xda652b : 0x27977b;
  const shade = war ? 0x415622 : troll ? 0x534b70 : dino ? 0x803123 : 0x15465a;
  const back = war ? 0x263932 : troll ? 0x383550 : dino ? 0x572331 : 0x11354d;
  const belly = war ? 0x9aa74f : troll ? 0xb9a3a7 : dino ? 0xffd995 : 0xc3dc99;
  const crest = war ? 0x231e19 : troll ? 0x968cad : dino ? 0xffe7b2 : 0xff8835;
  const gem = lit(war ? 0xffbc31 : dino ? 0x81f3ff : 0xffb837);
  const oval = (
    g: T.Group,
    c: number,
    p: Point,
    r: Point,
    rot: Point = [0, 0, 0],
  ) => rock(g, c, p, r, rot, true);
  const root = new T.Group();
  root.name = "Root";
  const frame = joint(root, "Pose"),
    hips = joint(frame, "Hips"),
    chest = joint(hips, "Spine"),
    neck = joint(chest, "Neck"),
    head = joint(neck, "Skull"),
    jaw = joint(head, "Jaw");
  const hip = troll ? 0.719 : 0.6;
  const crestSpike = (g: T.Group, a: Point, h: number, r: number) => {
    const [x, y, z] = a;
    rod(g, back, a, [x * 1.16, y + h * 0.43, z - h * 0.29], r, r * 0.72, 6);
    rod(
      g,
      crest,
      [x * 1.16, y + h * 0.43, z - h * 0.29],
      [x * 1.48, y + h, z - h * 0.96],
      r * 0.73,
      0.002,
      6,
    );
  };
  if (!troll) {
    oval(hips, skin, [0, 0.016, -0.028], [0.196, 0.206, 0.329]);
    oval(chest, skin, [0, 0.071, 0.172], [0.198, 0.202, 0.327], [-0.21, 0, 0]);
    oval(chest, belly, [0, 0.011, 0.235], [0.157, 0.155, 0.251], [-0.16, 0, 0]);
    oval(
      chest,
      shade,
      [0, 0.186, 0.092],
      [0.167, 0.117, 0.344],
      [-0.184, 0, 0],
    );
    neck.position.set(0, 0.117, 0.315);
    rod(neck, skin, [0, 0, 0], [0, 0.249, 0.19], 0.16, 0.129);
    rod(neck, belly, [0, -0.018, 0.056], [0, 0.184, 0.23], 0.127, 0.111);
    head.position.set(0, 0.255, 0.201);
    oval(head, skin, [0, 0.01, 0.067], [0.213, 0.194, 0.229]);
    oval(head, shade, [0, 0.082, 0.04], [0.202, 0.14, 0.215]);
    box(
      head,
      skin,
      [0, 0.009, 0.248],
      [0.281, 0.159, 0.339],
      [0.086, 0, 0],
      0.062,
    );
    oval(head, skin, [0, 0.034, 0.171], [0.162, 0.112, 0.185]);
    box(
      head,
      shade,
      [0, 0.02, 0.386],
      [0.241, 0.103, 0.085],
      [0.08, 0, 0],
      0.038,
    );
    box(head, mouth, [0, -0.072, 0.267], [0.227, 0.026, 0.27]);
    jaw.position.set(0, -0.074, 0.11);
    box(
      jaw,
      belly,
      [0, -0.048, 0.143],
      [0.217, 0.067, 0.295],
      [0, 0, 0],
      0.042,
    );
    box(jaw, mouth, [0, -0.012, 0.151], [0.188, 0.027, 0.254]);
    oval(jaw, 0xdb6455, [0, 0.001, 0.097], [0.063, 0.015, 0.118]);
    for (let i = 0; i < 6; i++)
      crestSpike(
        chest,
        [0, 0.243 + 0.025 * i, -0.21 + 0.112 * i],
        0.185 + 0.066 * Math.sin(i * 0.71),
        0.059,
      );
    crestSpike(neck, [0, 0.221, 0.066], 0.173, 0.057);
    crestSpike(head, [0, 0.186, 0.023], 0.138, 0.057);
    for (const s of sides) {
      oval(
        head,
        back,
        [s * 0.152, 0.045, 0.144],
        [0.065, 0.08, 0.093],
        [0, s * 0.3, 0],
      );
      oval(
        head,
        gem,
        [s * 0.175, 0.044, 0.163],
        [0.047, 0.058, 0.063],
        [0, s * 0.35, 0],
      );
      oval(
        head,
        ink,
        [s * 0.203, 0.047, 0.185],
        [0.021, 0.052, 0.013],
        [0, s * 0.35, 0],
      );
      oval(head, 0xffffff, [s * 0.21, 0.069, 0.173], [0.009, 0.011, 0.011]);
      rod(
        head,
        skin,
        [s * 0.13, 0.091, 0.237],
        [s * 0.187, 0.148, 0.026],
        0.036,
        0.051,
      );
      rock(head, ink, [s * 0.08, 0.049, 0.414], [0.022, 0.017, 0.022]);
      rod(
        head,
        belly,
        [s * 0.125, -0.042, 0.249],
        [s * 0.185, -0.018, 0.002],
        0.014,
        0.029,
      );
      for (let j = 0; j < 5; j++) {
        const z = 0.167 + j * 0.047;
        rod(
          head,
          bone,
          [s * 0.116, -0.057, z],
          [s * 0.109, -(j === 3 ? 0.143 : 0.105), z - 0.011],
          0.018,
          0.001,
          5,
        );
        if (j % 2 === 0)
          rod(
            jaw,
            bone,
            [s * 0.087, -0.021, z - 0.095],
            [s * 0.084, 0.015, z - 0.1],
            0.014,
            0.001,
            5,
          );
      }
      for (let j = 0; j < 3; j++) {
        const z = 0.015 + j * 0.096;
        crestSpike(
          chest,
          [s * 0.109, 0.229 + j * 0.02, z],
          0.092 + 0.011 * j,
          0.037,
        );
        rod(
          chest,
          dino ? belly : back,
          [s * 0.093, 0.262 + j * 0.013, z - 0.036],
          [s * 0.19, 0.084, z + 0.054],
          0.033,
          0.014,
          5,
        );
      }
      rod(
        head,
        dino ? bone : crest,
        [s * 0.111, 0.179, 0.109],
        [s * 0.188, 0.131, -0.084],
        0.022,
        0.043,
      );
    }
    if (dino) {
      // A blue kerchief and gold tag remain visible against terrain and in silhouette.
      rod(
        neck,
        0x1153a4,
        [0, 0.039, 0.039],
        [0, 0.123, 0.103],
        0.191,
        0.175,
        10,
      );
      rod(
        neck,
        0x21cbde,
        [0, 0.094, 0.081],
        [0, 0.117, 0.099],
        0.184,
        0.181,
        10,
      );
      rock(neck, 0x1268bc, [0.047, 0.009, 0.227], [0.098, 0.111, 0.034]);
      oval(neck, 0xffb330, [0.05, 0.027, 0.257], [0.049, 0.05, 0.018]);
      rock(neck, 0x138cd5, [0.17, 0.094, 0], [0.083, 0.074, 0.077]);
      rod(
        neck,
        0x198bd4,
        [0.18, 0.091, 0],
        [0.299, 0.041, -0.199],
        0.059,
        0.015,
        5,
      );
    }
  } else if (war) {
    warBody();
  } else {
    caveBody();
  }
  joint(jaw, "Bite_Contact", troll ? [0, 0.008, 0.355] : [0, -0.02, 0.29]);
  const tail: T.Group[] = [];
  if (!troll) {
    let parent = hips;
    for (let i = 0; i < 8; i++) {
      const link = joint(parent, "Tail" + i, [
        0,
        i === 0 ? 0.026 : 0,
        i === 0 ? -0.205 : -0.136,
      ]);
      const r = 0.141 - 0.0158 * i;
      rod(link, skin, [0, 0, 0.023], [0, 0, -0.147], r, r - 0.015, 9);
      rod(
        link,
        dino ? bone : shade,
        [0, 0, -0.051],
        [0, 0, -0.091],
        r - 0.003,
        r - 0.006,
      );
      crestSpike(
        link,
        [0, r * 0.74, -0.023],
        0.039 + r * 0.97,
        0.016 + r * 0.235,
      );
      if (i >= 5)
        for (const s of sides)
          rod(
            link,
            crest,
            [s * r * 0.6, 0, -0.053],
            [s * (r + 0.054), 0.011, -0.153],
            0.022,
            0.003,
            5,
          );
      parent = link;
      tail.push(link);
    }
    joint(parent, "Tail_Contact", [0, 0, -0.147]);
  }
  const limbs = sides.map((s, i) => {
    const thigh = joint(frame, "Thigh" + i),
      shin = joint(frame, "Shin" + i),
      boot = joint(frame, "Foot" + i);
    const r = troll ? 0.208 : 0.107;
    rod(thigh, skin, [0, 0.01, 0], [0, -1.04, 0], r * 1.13, r * 0.714);
    oval(thigh, skin, [0, -0.32, 0.003], [r * 1.24, 0.68, r * 1.11]);
    oval(shin, skin, [0, 0, 0], [r * 0.77, 0.206, r * 0.78]);
    rod(shin, shade, [0, 0, 0], [0, -1, 0], r * 0.785, r * 0.625);
    if (!troll) {
      for (let j = 0; j < 3; j++) {
        const y = -0.06 - j * 0.17;
        rod(
          thigh,
          dino ? belly : shade,
          [s * 0.098, y, -0.063],
          [s * 0.133, y - 0.09, 0.042],
          0.031,
          0.009,
          5,
        );
      }
      rod(boot, shade, [0, 0.171, -0.079], [0, 0.054, 0.064], 0.058, 0.068);
      rod(boot, ink, [0, 0.147, -0.049], [0, 0.146, -0.135], 0.031, 0.001, 6);
      curl(
        boot,
        nail,
        [
          [-s * 0.062, 0.051, 0.101],
          [-s * 0.079, 0.121, 0.14],
          [-s * 0.081, 0.148, 0.202],
          [-s * 0.081, 0.119, 0.223],
        ],
        [0.033, 0.032, 0.02, 0.001],
      );
      joint(boot, "Rake_Contact" + i, [-s * 0.081, 0.119, 0.223]);
    }
    const sole = troll ? 0.105 : 0.053;
    oval(
      boot,
      skin,
      [0, sole, troll ? 0.04 : 0.065],
      [r, sole, troll ? 0.247 : 0.117],
    );
    for (let j = -1; j <= 1; j++) {
      const x = j * r * 0.63,
        z = troll ? 0.224 : 0.14;
      oval(
        boot,
        skin,
        [x, sole * 0.82, z],
        [r * 0.38, sole * 0.811, sole * 0.88],
      );
      rod(
        boot,
        troll ? bone : nail,
        [x, sole * 0.77, z],
        [x * 1.185, 0.009, z + sole * (j === 0 ? 1.76 : 1.39)],
        sole * 0.52,
        0.003,
        6,
      );
    }
    const upper = joint(frame, "UpperArm" + i),
      lower = joint(frame, "Forearm" + i),
      hand = joint(frame, "Hand" + i);
    const arm = troll ? 0.201 : 0.063;
    rod(upper, skin, [0, 0, 0], [0, -1, 0], arm * 1.18, arm * 0.89);
    oval(upper, skin, [0, -0.39, 0], [arm * 1.14, 0.627, arm * 1.15]);
    oval(lower, shade, [0, -0.058, 0], [arm, 0.27, arm]);
    rod(lower, shade, [0, -0.02, 0], [0, -1, 0], arm * 1.04, arm * 0.76);
    if (war) {
      rod(lower,s<0?0x3b4045:0x8d4921,[0,-0.393,0],[0,-0.786,0],0.275,0.221);
      rod(lower,0xc09558,[0,-0.384,0],[0,-0.434,0],0.28,0.278);
      oval(lower, skin, [0, -0.44, 0], [0.269, 0.43, 0.237]);
      for (let j = 0; j < 3; j++) {
        const y = -0.67 - 0.095 * j;
        rod(lower, j === 1 ? 0xc48a54 : 0x652e24, [0, y, 0], [0, y - 0.075, 0], 0.209 - j * 0.016);
      }
      rod(upper, 0x344b35, [s * 0.16, -0.19, 0.105], [s * 0.14, -0.38, 0.115], 0.017, 0.008, 6);
    } else if (troll) {
      oval(lower, skin, [0, -0.481, 0], [0.251, 0.493, 0.24]);
      for (let j = 0; j < 3; j++)
        rock(
          lower,
          back,
          [s * 0.189, -0.25 - 0.18 * j, 0],
          [0.12, 0.15, 0.127],
        );
    } else {
      rod(
        lower,
        crest,
        [0, -0.14, -0.027],
        [s * 0.04, -0.026, -0.139],
        0.042,
        0.002,
      );
    }
    const k = troll ? 2.12 : 1;
    hand.scale.setScalar(k);
    oval(hand, skin, [0, -0.022, 0.029], [0.09, 0.072, 0.092]);
    for (let j = -1; j <= 1; j++) {
      const x = 0.053 * j,
        z = j ? 0.103 : 0.132;
      rod(hand, shade, [x, -0.032, 0.043], [x * 1.28, -0.036, z], 0.036, 0.027);
      curl(
        hand,
        troll ? bone : nail,
        [
          [x * 1.24, -0.032, z],
          [x * 1.46, -0.055, z + 0.053],
          [x * 1.63, -0.129, z + 0.088],
        ],
        [0.029, 0.021, 0.001],
      );
    }
    rod(
      hand,
      shade,
      [-s * 0.063, -0.028, 0.014],
      [-s * 0.117, -0.038, 0.087],
      0.037,
      0.014,
    );
    joint(hand, "Claw_Contact" + i, [0, -0.129, 0.22]);
    return { s, thigh, shin, boot, upper, lower, hand };
  });
  function warBody() {
    // Original soldier's silhouette: olive hide, broad upper body, blunt angular
    // skull, swept ears, war paint, upright neck and crimson waist cloth.
    // Asymmetric costume only. Both grips remain empty.
    oval(hips, shade, [0, 0, 0], [0.395, 0.265, 0.315]);
    oval(chest, skin, [0, 0.37, -0.075], [0.47, 0.537, 0.345]);
    oval(chest, shade, [0, 0.64, -0.14], [0.58, 0.365, 0.34]);
    oval(chest, belly, [0, 0.30, 0.14], [0.298, 0.37, 0.226]);
    neck.position.set(0, 0.75, 0.122);
    rod(neck, skin, [0, -0.2, -0.02], [0, 0.07, 0.15], 0.228, 0.19);
    head.position.set(0, 0.048, 0.231);
    box(head, skin, [0, 0.09, 0.012], [0.476, 0.56, 0.45], [0.03, 0, 0], 0.092);
    oval(head, skin, [0, 0.21, -0.019], [0.258, 0.215, 0.247]);
    box(head, shade, [0, -0.043, 0.218], [0.38, 0.23, 0.25], [0, 0, 0], 0.049);
    box(head, ink, [0, -0.12, 0.228], [0.357, 0.043, 0.214]);
    jaw.position.set(0, -0.123, 0.036);
    box(jaw, skin, [0, -0.079, 0.185], [0.449, 0.165, 0.368], [0, 0, 0], 0.065);
    oval(jaw, belly, [0, -0.115, 0.267], [0.184, 0.11, 0.147]);
    box(jaw, mouth, [0, -0.002, 0.207], [0.34, 0.045, 0.279]);
    rock(head, skin, [0, 0.055, 0.343], [0.108, 0.143, 0.125]);
    // Long, swept locks follow the skull through the bite.
    oval(head, crest, [0,0.275,-0.076], [0.295,0.182,0.267]);
    for (let j = -5; j <= 5; j++) {
      const x = j * 0.047;
      curl(head, j % 2 ? crest : 0x392d1c, [[x,0.333,0.136-Math.abs(x)*0.46],
        [x*1.09,0.46-Math.abs(x)*0.37,-0.061],[x*1.58,0.352,-0.28],
        [x*1.84,0.147+0.093*Math.sin(j),-0.426],[x*2.19,0.043*Math.cos(j),-0.54]],
        [0.05,0.073,0.061,0.037,0.002]);
    }
    for (const s of sides) {
      for (let i=0;i<3;i++) {
        curl(head, i===1 ? 0x483625 : crest, [[s*0.163,0.345,0.068-i*0.07],
          [s*0.29,0.237,0.021-i*0.076],[s*(0.312+i*0.049),-0.052,-0.12-i*0.041],
          [s*(0.401+i*0.031),-0.206,-0.19]], [0.061,0.068,0.043,0.002]);
      }
    }
    for (const s of sides) {
      oval(chest, skin, [s * 0.246, 0.565, 0.146], [0.313, 0.226, 0.255]);
      oval(chest, skin, [s * 0.515, 0.645, 0.002], [0.30, 0.278, 0.302]);
      for (let j=0; j<3; j++) {
        oval(chest, j === 1 ? 0x95a56f : skin, [s*0.143, 0.33 - j*0.11, 0.268 - j*0.019], [0.139, 0.092, 0.118]);
      }
      // Scarlet war paint and two small, healed scars.
      rod(chest, 0x9a493a, [s*0.43, 0.67, 0.274], [s*0.22, 0.45, 0.335], 0.037, 0.018, 6);
      rod(chest, 0xc5ac80, [s*0.4, 0.37, 0.262], [s*0.31, 0.27, 0.282], 0.011, 0.008, 5);
      rod(head, shade, [s*0.195, 0.079, -0.039], [s*0.453, 0.17, -0.139], 0.089, 0.002, 6);
      oval(head, ink, [s*0.126, 0.125, 0.234], [0.097, 0.064, 0.048], [0, s*0.25, s*0.29]);
      oval(head, gem, [s*0.126, 0.125, 0.266], [0.054, 0.031, 0.022], [0, s*0.25, s*0.29]);
      box(head, shade, [s*0.133, 0.185, 0.241], [0.245, 0.091, 0.113], [0, s*0.27, s*0.30]);
      rock(head, ink, [s*0.047, 0.023, 0.432], [0.026, 0.023, 0.014]);
      box(head, 0xaf4734, [s*0.15, 0.08, 0.278], [0.047, 0.104, 0.018], [0.06, s*0.27, s*0.22]);
      curl(jaw, bone, [[s*0.155, -0.077, 0.33], [s*0.164, 0.017, 0.385], [s*0.174, 0.084, 0.367]], [0.041, 0.028, 0.002]);
      rod(head, bone, [s*0.102, -0.096, 0.31], [s*0.109, -0.192, 0.332], 0.033, 0.002, 6);
      rod(jaw, bone, [s*0.065, -0.026, 0.347], [s*0.059, 0.043, 0.371], 0.026, 0.002, 5);
    }
    // One layered shoulder guard, leaving both natural attacks unobstructed.
    const brass = 0xd09a51;
    oval(chest, 0x633725, [-0.527,0.712,-0.016],[0.32,0.221,0.315]);
    oval(chest, brass, [-0.538,0.744,-0.015],[0.335,0.222,0.331]);
    oval(chest, 0xa35d26, [-0.53,0.78,-0.015],[0.321,0.219,0.329]);
    rod(chest, brass, [-0.749,0.836,0.037],[-1.018,0.902,0.046],0.087,0.002,7);
    for (let i=0;i<3;i++) {
      oval(chest,i===0?0x504841:0x655949,[0,0.238+i*0.119,0.166],[0.406+i*0.047,0.168,0.25]);
      for (const s of sides) rod(chest,0xab864e,[0,0.176+i*0.12,0.405],[s*0.321,0.251+i*0.12,0.343],0.015,0.015,6);
    }
    oval(chest, 0x482629, [0.536,0.728,-0.004], [0.334,0.256,0.336]);
    oval(chest, brass, [0.543,0.765,-0.01], [0.339,0.238,0.343]);
    oval(chest, 0x37404b, [0.545,0.81,-0.015], [0.335,0.222,0.337]);
    for (let i = -1; i <= 1; i++) {
      rod(chest, brass, [0.662,0.94,i*0.143], [0.698,1.002,i*0.155],0.081,0.063,7);
      rod(chest, bone, [0.696,0.994,i*0.155], [0.805,1.18-0.062*Math.abs(i),i*0.226],0.057,0.001,7);
      oval(chest, brass,[0.556+i*0.143,0.816,0.32-0.032*Math.abs(i)],[0.022,0.022,0.022]);
      oval(chest, brass,[-0.53+i*0.119,0.81,0.314-0.028*Math.abs(i)],[0.021,0.021,0.021]);
      rod(head,bone,[i*0.055,-0.109,0.342],[i*0.055,-0.169,0.345],0.024,0.001,5);
      rod(head,0xc5966a,[-0.174+i*0.037,0.321,0.196],[-0.117+i*0.032,0.204,0.294],0.012,0.004,5);
    }
    for (const s of sides) {
      oval(head, ink,[s*0.123,0.128,0.286],[0.009,0.023,0.005]);
      oval(head, shade,[s*0.194,0.011,0.176],[0.071,0.078,0.073]);
      rod(head,0x9d3927,[s*0.13,0.067,0.311],[s*0.22,-0.036,0.246],0.023,0.008);
    }
    curl(chest,0x502423,[[0.403,0.79,0.203],[0.351,0.545,0.405],[0,0.32,0.426],[-0.343,0.125,0.256]], [0.061,0.058,0.059,0.06]);
    box(chest, brass,[0.19,0.424,0.467],[0.118,0.13,0.028],[0,0,0.59]);
    box(chest,0x472626,[0.19,0.424,0.486],[0.069,0.078,0.018],[0,0,0.59]);
    // Decorative cloth and leather, no breastplate, no shield, no weapon.
    oval(hips, 0x492f2a, [0, 0.018, 0], [0.434, 0.135, 0.38]);
    for (let i=-2; i<=2; i++) {
      const a=0.49*i;
      box(hips, i%2 ? 0x81372b : 0xab4934, [0.355*Math.sin(a), -0.10, 0.356*Math.cos(a)], [0.206, 0.42 - Math.abs(i)*0.08, 0.067], [-0.16, a, 0]);
      box(hips, 0x6a2925, [0.363*Math.sin(a), -0.224 + Math.abs(i)*0.04, 0.379*Math.cos(a)], [0.173, 0.037, 0.04], [-0.16, a, 0]);
    }
    box(hips, 0x94704b, [0, 0.018, 0.402], [0.21, 0.123, 0.065], [0,0,0], 0.018);
    box(hips, 0x4c362b, [0, 0.018, 0.439], [0.115, 0.064, 0.029], [0,0,0], 0.009);
  }
  function caveBody() {
    // A low, wide wedge with a projecting lower jaw, pale hide and dark horn plates.
    oval(hips, shade, [0, 0, 0], [0.39, 0.262, 0.315]);
    oval(chest, skin, [0, 0.36, -0.071], [0.502, 0.553, 0.362]);
    oval(chest, shade, [0, 0.679, -0.15], [0.603, 0.408, 0.381]);
    oval(chest, belly, [0, 0.307, 0.112], [0.351, 0.394, 0.24]);
    neck.position.set(0, 0.67, 0.122);
    head.position.set(0, 0.048, 0.231);
    box(
      head,
      skin,
      [0, 0.075, 0.029],
      [0.573, 0.502, 0.502],
      [0.06, 0, 0],
      0.133,
    );
    oval(head, skin, [0, 0.19, -0.033], [0.307, 0.237, 0.281]);
    box(
      head,
      shade,
      [0, -0.031, 0.226],
      [0.471, 0.207, 0.244],
      [0, 0, 0],
      0.061,
    );
    box(head, ink, [0, -0.116, 0.231], [0.433, 0.055, 0.211]);
    jaw.position.set(0, -0.123, 0.036);
    box(jaw, skin, [0, -0.082, 0.184], [0.496, 0.172, 0.395], [0, 0, 0], 0.075);
    oval(jaw, belly, [0, -0.108, 0.264], [0.211, 0.121, 0.155]);
    box(jaw, mouth, [0, -0.002, 0.207], [0.416, 0.044, 0.288]);
    oval(jaw, 0xd96162, [0, 0.012, 0.198], [0.124, 0.033, 0.107]);
    rock(head, shade, [0, 0.066, 0.342], [0.136, 0.112, 0.1]);
    for (let i = -2; i <= 2; i++)
      rock(
        head,
        back,
        [i * 0.083, 0.348 - 0.018 * Math.abs(i), -0.053],
        [0.089, 0.117, 0.138],
        [0.49, 0, -i * 0.32],
      );
    for (const s of sides) {
      oval(chest, skin, [s * 0.255, 0.565, 0.127], [0.334, 0.24, 0.245]);
      oval(chest, skin, [s * 0.539, 0.624, 0], [0.315, 0.313, 0.332]);
      for (let j = 0; j < 4; j++) {
        const z = -0.253 + j * 0.142;
        rock(
          chest,
          back,
          [s * (0.525 + 0.045 * j), 0.845 - j * 0.042, z],
          [0.212, 0.179, 0.169],
        );
        rock(
          chest,
          shade,
          [s * (0.544 + 0.047 * j), 0.898 - j * 0.043, z],
          [0.148, 0.15, 0.133],
        );
      }
      rock(chest, back, [s * 0.306, 0.946, -0.202], [0.209, 0.203, 0.26]);
      for (let j = 0; j < 3; j++)
        oval(
          chest,
          0x595275,
          [s * (0.665 + j * 0.033), 0.683 - j * 0.011, 0.286 - j * 0.035],
          [0.045, 0.031, 0.05],
        );
      // Torn ear, hooded eye, broad nose and a curved boar-like tusk.
      rod(
        head,
        shade,
        [s * 0.232, 0.062, 0.012],
        [s * 0.449, 0.167, -0.068],
        0.109,
        0.001,
        6,
      );
      oval(
        head,
        ink,
        [s * 0.151, 0.115, 0.253],
        [0.114, 0.08, 0.048],
        [0, s * 0.248, s * 0.31],
      );
      oval(
        head,
        gem,
        [s * 0.15, 0.115, 0.283],
        [0.062, 0.04, 0.025],
        [0, s * 0.236, s * 0.32],
      );
      box(
        head,
        back,
        [s * 0.161, 0.177, 0.263],
        [0.298, 0.099, 0.118],
        [0, s * 0.26, s * 0.32],
      );
      rock(head, ink, [s * 0.053, 0.044, 0.413], [0.031, 0.024, 0.019]);
      curl(
        jaw,
        bone,
        [
          [s * 0.18, -0.074, 0.327],
          [s * 0.224, 0.019, 0.381],
          [s * 0.242, 0.168, 0.343],
        ],
        [0.062, 0.049, 0.002],
      );
      rod(
        head,
        bone,
        [s * 0.123, -0.097, 0.313],
        [s * 0.112, -0.192, 0.333],
        0.039,
        0.002,
        6,
      );
      rod(
        jaw,
        bone,
        [s * 0.074, -0.026, 0.347],
        [s * 0.065, 0.052, 0.371],
        0.029,
        0.002,
        5,
      );
      for (let j = 0; j < 3; j++)
        rock(
          jaw,
          back,
          [s * (0.045 + j * 0.066), -0.181, 0.264 - j * 0.031],
          [0.058, 0.112 - j * 0.015, 0.077],
        );
    }
    const leather = 0x613832;
    oval(hips, leather, [0, 0.017, 0], [0.431, 0.153, 0.393]);
    for (let i = -2; i <= 2; i++) {
      const a = 0.51 * i;
      box(
        hips,
        i % 2 ? 0x8d5141 : 0x582e34,
        [0.338 * Math.sin(a), -0.099, 0.338 * Math.cos(a)],
        [0.199, 0.399 - Math.abs(i) * 0.078, 0.075],
        [-0.16, a, 0],
      );
      rod(
        hips,
        bone,
        [0.367 * Math.sin(a), 0.066, 0.403 * Math.cos(a)],
        [0.39 * Math.sin(a), -0.063, 0.426 * Math.cos(a)],
        0.034,
        0.004,
        5,
      );
    }
    box(
      hips,
      0xbe854c,
      [0, 0.008, 0.416],
      [0.153, 0.153, 0.061],
      [0, 0, 0.785],
    );
    box(
      hips,
      0x336e65,
      [0, 0.008, 0.449],
      [0.095, 0.095, 0.042],
      [0, 0, 0.785],
    );
  }
  finish();
  root.traverse((n) => {
    if (!(n instanceof T.Mesh)) return;
    if (war) n.geometry.deleteAttribute("normal");
    const geo = mergeVertices(n.geometry, 1e-5);
    geo.setAttribute(
      "color",
      new T.Uint8BufferAttribute(
        Uint8Array.from(geo.getAttribute("color").array, (c: number) =>
          Math.round(c * 255),
        ),
        3,
        true,
      ),
    );
    n.geometry = geo;
  });
  return { root, frame, hips, chest, neck, head, jaw, tail, limbs, hip, troll };
}
export type Rig = ReturnType<typeof creature>;
async function build() {
  const only = process.argv.includes("--only") ? process.argv[process.argv.indexOf("--only") + 1] : undefined;
  const selected = TRANSFORMATION_TOKENS.filter(t => !only || t.id === only);
  if (!selected.length || (process.argv.includes("--only") && !only)) throw new Error("Unknown --only token");
  const manifestPath = "assets/monsters/transformacoes/manifest.json";
  // Selective rebuild leaves all previous files and their manifest entries byte-identical.
  const manifest = only
    ? (JSON.parse(readFileSync(manifestPath, "utf8")) as Array<(typeof TRANSFORMATION_TOKENS)[number] & { bytes: number; sha256: string; seconds: Record<string, number> }>).filter(m => m.id !== only)
    : [];
  for (const token of selected) {
    const rig = creature(token.id);
    const clips = animate(rig, token);
    const file = "public" + token.url;
    const bytes = await exportGlb(rig.root, clips, file);
    const sha256 = createHash("sha256")
      .update(readFileSync(file))
      .digest("hex");
    manifest.push({
      ...token,
      bytes,
      sha256,
      seconds: Object.fromEntries(clips.map((c) => [c.name, c.duration])),
    });
  }
  writeFileSync(
    manifestPath,
    JSON.stringify(manifest, null, 2) + "\n",
  );
}
void build();
