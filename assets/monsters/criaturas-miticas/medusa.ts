// Medusa (medusa) — Medium 1x1 stylized KayKit-inspired low-poly miniature.
// Poised serpentine gorgon with seven 3-joint articulated snakes crowning her head,
// classical pleated sea-teal chiton with tarnished gold armor accents, ornamental hip dagger,
// and an articulated serpent-carved shortbow with live Arrow_Origin socket matching her SRD ranged attack.
import * as T from "three";
import {
  TAU,
  addMesh,
  bakeCharacterClips,
  ell,
  env,
  glowMat,
  grp,
  loft,
  mat,
  metalMat,
  plate,
  rod,
  smooth01,
  stretchSegmentLocal,
  tube,
  type BakedModelResult,
} from "./lib";

export const MEDUSA_RELEASE_U = 0.5;

export function buildMedusa(): BakedModelResult {
  const skin = mat("Pele oliva-jade", 0x6f916a, { roughness: 0.78 });
  const skinDark = mat("Sombra escamada", 0x4d6b4a, { roughness: 0.82 });
  const snakeMain = mat("Serpente esmeralda", 0x3b6e44, { roughness: 0.72, metalness: 0.08 });
  const snakeBelly = mat("Serpente oliva-ouro", 0x8ea852, { roughness: 0.76 });
  const snakeDark = mat("Serpente musgo escuro", 0x264a30, { roughness: 0.76 });
  const cloth = mat("Túnica petróleo", 0x1d3f40, { roughness: 0.88 });
  const clothDark = mat("Dobras petróleo", 0x132b2d, { roughness: 0.9 });
  const gold = metalMat("Ouro antigo", 0xcfa044, 0.38, 0.66);
  const bronze = metalMat("Bronze oxidado", 0x8d6730, 0.48, 0.56);
  const leather = mat("Couro escuro", 0x37261d, { roughness: 0.84 });
  const bowWood = mat("Teixo enegrecido", 0x432b1c, { roughness: 0.82 });
  const bowStringMat = mat("Corda do arco", 0xdfd3b4, { roughness: 0.7 });
  const arrowWood = mat("Haste da flecha", 0xb89662, { roughness: 0.82 });
  const fletchMat = mat("Empenagem esmeralda", 0x4db86b, { roughness: 0.76 });
  const eyeSocket = mat("Kohl escuro", 0x18211b, { roughness: 0.92 });
  const eyeGlow = glowMat("Olho gorgona", 0xbfff47, 0x88e61e, 1.15);
  const snakeEyeGlow = glowMat("Olho serpente", 0xffd74a, 0xe89b14, 1.0);
  const ivory = mat("Presas", 0xf2e8cf, { roughness: 0.68 });

  const root = new T.Group();
  root.name = "Root";

  const core = grp(root, "Medusa_Core", [0, 0.65, 0]);
  const chest = grp(core, "Medusa_Chest", [0, 0.14, 0.0]);
  const head = grp(chest, "Medusa_Head", [0, 0.365, 0.02]);
  const jaw = grp(head, "Medusa_Jaw", [0, -0.064, 0.044]);

  // === PELVIS, CLASSICAL PLEATED CHITON SKIRT, GOLD BELT & ORNAMENTAL HIP DAGGER ===
  loft(
    core,
    "Quadril_Medusa",
    [
      { center: [0, -0.06, 0], rx: 0.165, ry: 0.135 },
      { center: [0, 0.05, 0], rx: 0.175, ry: 0.142 },
      { center: [0, 0.14, 0], rx: 0.135, ry: 0.108 },
    ],
    cloth,
    12,
  );
  addMesh(
    core,
    "Cinto_Ouro",
    new T.TorusGeometry(0.144, 0.025, 7, 16),
    gold,
    [0, 0.118, 0.0],
    [Math.PI / 2, 0, 0],
    [1.06, 0.86, 1],
  );
  ell(core, "Fecho_Serpente", [0, 0.118, 0.138], [0.048, 0.036, 0.022], gold, 9);
  ell(core, "Gema_Cinto", [0, 0.118, 0.156], [0.02, 0.02, 0.012], eyeGlow, 7);

  // Split pleated classical skirt panels (open at legs for clean stalking stride)
  plate(
    core,
    "Saia_Frontal",
    [
      [-0.1, 0.1],
      [0.1, 0.1],
      [0.125, -0.26],
      [0, -0.32],
      [-0.125, -0.26],
    ],
    0.02,
    cloth,
    [0, 0.02, 0.135],
    [0.14, 0, 0],
    0.005,
  );
  plate(
    core,
    "Saia_Traseira",
    [
      [-0.13, 0.1],
      [0.13, 0.1],
      [0.16, -0.3],
      [-0.16, -0.3],
    ],
    0.022,
    clothDark,
    [0, 0.02, -0.132],
    [-0.14, 0, 0],
    0.005,
  );
  for (const s of [-1, 1]) {
    plate(
      core,
      `Saia_Lateral_${s > 0 ? "L" : "R"}`,
      [
        [-0.085, 0.1],
        [0.085, 0.1],
        [0.105, -0.22],
        [-0.105, -0.22],
      ],
      0.018,
      cloth,
      [s * 0.165, 0.02, 0],
      [0, Math.PI / 2, -s * 0.14],
      0.004,
    );
  }

  // Ornamental sheathed curved dagger at right hip (visual nod to SRD text; shortbow is executable attack)
  const hipDagger = grp(core, "Adaga_Cintura", [-0.175, 0.06, 0.05], [0.35, -0.2, 0.18]);
  rod(hipDagger, "Bainha_Adaga", [0, 0, 0], [0, -0.2, 0.04], 0.024, 0.012, leather, 6);
  rod(hipDagger, "Cabo_Adaga", [0, 0.0, 0], [0, 0.09, -0.015], 0.015, 0.018, bronze, 6);
  ell(hipDagger, "Guarda_Adaga", [0, 0.01, 0], [0.042, 0.014, 0.018], gold, 6);

  // === REGAL SCALED TORSO, GOLD CORSET COLLAR & BACK QUIVER ===
  loft(
    chest,
    "Torso_Medusa",
    [
      { center: [0, -0.01, 0], rx: 0.128, ry: 0.102 },
      { center: [0, 0.12, 0.012], rx: 0.166, ry: 0.13 },
      { center: [0, 0.255, 0.01], rx: 0.184, ry: 0.132 },
      { center: [0, 0.335, 0.005], rx: 0.115, ry: 0.095 },
    ],
    cloth,
    12,
  );
  // Sculpted gold gorgon pectoral plate & high collar
  plate(
    chest,
    "Couraca_Ouro",
    [
      [-0.145, 0.28],
      [0, 0.25],
      [0.145, 0.28],
      [0.12, 0.07],
      [0, 0.01],
      [-0.12, 0.07],
    ],
    0.028,
    gold,
    [0, 0.01, 0.122],
    [-0.06, 0, 0],
    0.007,
  );
  plate(
    chest,
    "Gola_Real",
    [
      [-0.13, 0.06],
      [-0.16, -0.05],
      [0.16, -0.05],
      [0.13, 0.06],
    ],
    0.024,
    bronze,
    [0, 0.34, -0.075],
    [0.24, 0, 0],
    0.006,
  );
  rod(chest, "Pescoco_Medusa", [0, 0.31, 0.005], [0, 0.39, 0.02], 0.058, 0.054, skin, 8);

  // Quiver slung diagonally across upper back with emerald-fletched arrows
  const quiver = grp(chest, "Aljava_Costas", [-0.08, 0.17, -0.155], [0.16, 0.1, -0.34]);
  rod(quiver, "Corpo_Aljava", [0, -0.17, 0], [0, 0.15, 0], 0.044, 0.056, leather, 8);
  addMesh(quiver, "Borda_Aljava", new T.TorusGeometry(0.056, 0.012, 6, 12), gold, [0, 0.145, 0], [Math.PI / 2, 0, 0]);
  for (let ai = -1; ai <= 1; ai++) {
    rod(quiver, `Haste_Aljava_${ai}`, [ai * 0.022, 0.13, 0], [ai * 0.026, 0.24, 0], 0.007, 0.007, arrowWood, 5);
    plate(
      quiver,
      `Pena_Aljava_${ai}`,
      [
        [-0.018, 0.03],
        [0.018, 0.03],
        [0.012, -0.04],
        [-0.012, -0.04],
      ],
      0.006,
      fletchMat,
      [ai * 0.025, 0.22, 0],
      [0, ai * 0.5, 0],
      0.001,
    );
  }

  // === HEAD & SEVEN 3-JOINT ARTICULATED WRITHING SERPENTS ===
  ell(head, "Cranio_Medusa", [0, 0.072, 0], [0.132, 0.142, 0.136], skin, 11);
  ell(head, "Coroa_Escamas", [0, 0.135, -0.01], [0.142, 0.095, 0.14], snakeDark, 10);
  // Gold diadem rim across forehead
  addMesh(
    head,
    "Diadema_Ouro",
    new T.TorusGeometry(0.136, 0.014, 6, 16, Math.PI * 1.1),
    gold,
    [0, 0.12, 0.01],
    [Math.PI / 2 + 0.12, 0, -Math.PI * 0.05],
  );
  ell(head, "Nariz_Medusa", [0, 0.046, 0.134], [0.02, 0.032, 0.022], skinDark, 7);
  for (const s of [-1, 1]) {
    ell(head, `Kohl_${s}`, [s * 0.054, 0.075, 0.116], [0.036, 0.022, 0.018], eyeSocket, 8);
    ell(head, `Olho_Medusa_${s}`, [s * 0.055, 0.075, 0.129], [0.023, 0.016, 0.012], eyeGlow, 8);
  }
  ell(jaw, "Queixo_Medusa", [0, -0.012, 0.038], [0.072, 0.042, 0.068], skin, 8);

  // Seven articulated serpents radiating from Medusa's crown!
  interface SnakeRig {
    base: T.Group;
    mid: T.Group;
    tip: T.Group;
    phase: number;
    yawBias: number;
    pitchBias: number;
  }
  const snakeConfigs: Array<{
    pos: [number, number, number];
    rot: [number, number, number];
    len1: number;
    len2: number;
    phase: number;
    hood: boolean;
  }> = [
    // Center high crest cobra
    { pos: [0, 0.195, 0.04], rot: [-0.25, 0, 0], len1: 0.16, len2: 0.15, phase: 0.0, hood: true },
    // Left & Right front temple serpents arching forward-outward
    { pos: [0.105, 0.175, 0.045], rot: [-0.18, 0.42, -0.48], len1: 0.155, len2: 0.145, phase: 1.1, hood: true },
    { pos: [-0.105, 0.175, 0.045], rot: [-0.18, -0.42, 0.48], len1: 0.155, len2: 0.145, phase: 2.3, hood: true },
    // Left & Right lateral framing serpents
    { pos: [0.13, 0.115, -0.02], rot: [0.08, 0.85, -0.85], len1: 0.15, len2: 0.14, phase: 3.4, hood: false },
    { pos: [-0.13, 0.115, -0.02], rot: [0.08, -0.85, 0.85], len1: 0.15, len2: 0.14, phase: 4.5, hood: false },
    // Left & Right rear flowing serpents
    { pos: [0.085, 0.145, -0.095], rot: [0.42, 0.35, -0.35], len1: 0.165, len2: 0.155, phase: 5.2, hood: false },
    { pos: [-0.085, 0.145, -0.095], rot: [0.42, -0.35, 0.35], len1: 0.165, len2: 0.155, phase: 0.7, hood: false },
  ];

  const snakes: SnakeRig[] = snakeConfigs.map((cfg, idx) => {
    const base = grp(head, `Snake_${idx}_Base`, cfg.pos, cfg.rot);
    const mid = grp(base, `Snake_${idx}_Mid`, [0, cfg.len1, 0]);
    const tip = grp(mid, `Snake_${idx}_Head`, [0, cfg.len2, 0.02]);

    const bodyMat = idx % 2 === 0 ? snakeMain : snakeDark;
    tube(
      base,
      `Serpente_Seg1_${idx}`,
      [
        [0, 0, 0],
        [0, cfg.len1 * 0.52, 0.024],
        [0, cfg.len1, 0.0],
      ],
      [0.032, 0.028, 0.024],
      bodyMat,
      5,
      6,
    );
    tube(
      mid,
      `Serpente_Seg2_${idx}`,
      [
        [0, 0, 0],
        [0, cfg.len2 * 0.55, -0.015],
        [0, cfg.len2, 0.02],
      ],
      [0.024, 0.021, 0.018],
      idx % 3 === 0 ? snakeBelly : bodyMat,
      5,
      6,
    );
    // Viper head + optional flared cobra hood + golden pinpoint eyes + fangs
    ell(tip, `Cabeca_Serp_${idx}`, [0, 0.015, 0.042], [0.028, 0.022, 0.046], bodyMat, 7);
    if (cfg.hood) {
      plate(
        tip,
        `Capuz_Serp_${idx}`,
        [
          [-0.044, 0.015],
          [0, 0.035],
          [0.044, 0.015],
          [0.028, -0.035],
          [-0.028, -0.035],
        ],
        0.01,
        snakeBelly,
        [0, -0.01, 0.005],
        [0.4, 0, 0],
        0.002,
      );
    }
    for (const es of [-1, 1]) {
      ell(tip, `Olho_Serp_${idx}_${es}`, [es * 0.017, 0.024, 0.06], [0.007, 0.006, 0.006], snakeEyeGlow, 5);
      rod(tip, `Presa_Serp_${idx}_${es}`, [es * 0.01, 0.004, 0.076], [es * 0.01, -0.016, 0.082], 0.004, 0.001, ivory, 4);
    }

    return {
      base,
      mid,
      tip,
      phase: cfg.phase,
      yawBias: cfg.rot[1],
      pitchBias: cfg.rot[0],
    };
  });

  // === ARMS, GOLD ARMLETS & ARTICULATED SERPENT SHORTBOW (EXECUTABLE SRD ATTACK: `shortbow`) ===
  const arms: Record<"L" | "R", { shoulder: T.Group; elbow: T.Group; hand: T.Group }> = {} as never;
  for (const s of [-1, 1]) {
    const tag = s === -1 ? "R" : "L";
    const shoulder = grp(chest, `Medusa_Shoulder_${tag}`, [s * 0.21, 0.26, 0.01]);
    const elbow = grp(shoulder, `Medusa_Elbow_${tag}`, [0, -0.23, 0]);
    const hand = grp(elbow, `Medusa_Hand_${tag}`, [0, -0.215, 0]);

    ell(shoulder, `Ombreira_Ouro_${tag}`, [s * 0.015, 0.015, 0], [0.082, 0.058, 0.082], gold, 8, [0, 0, -s * 0.25]);
    rod(shoulder, `Braco_${tag}`, [0, -0.01, 0], [0, -0.225, 0], 0.052, 0.044, skin, 8);
    addMesh(shoulder, `Bracelete_Sup_${tag}`, new T.TorusGeometry(0.05, 0.012, 6, 12), gold, [0, -0.11, 0], [Math.PI / 2, 0, 0]);
    rod(elbow, `Antebraco_${tag}`, [0, 0, 0], [0, -0.21, 0], 0.044, 0.036, skin, 8);
    rod(elbow, `Bracadeira_${tag}`, [0, -0.11, 0], [0, -0.195, 0], 0.044, 0.04, bronze, 8);
    ell(hand, `Mao_${tag}`, [0, -0.035, 0.01], [0.044, 0.048, 0.042], skinDark, 8);

    arms[tag] = { shoulder, elbow, hand };
  }

  // Serpent-carved recurve shortbow held in left hand (`arms.L.hand`)
  // Local bow space: +Y upper limb, -Y lower limb, +Z firing direction toward target, -Z bowstring pull direction.
  const bow = grp(arms.L.hand, "Arco_Serpente", [0, -0.04, 0.045], [0, 0, 0]);
  rod(bow, "Empunhadura_Arco", [0, -0.06, 0], [0, 0.06, 0], 0.022, 0.022, gold, 7);
  const topTipLocal = new T.Vector3(0, 0.35, -0.095);
  const botTipLocal = new T.Vector3(0, -0.35, -0.095);
  tube(
    bow,
    "Arco_Sup",
    [
      [0, 0.045, 0],
      [0, 0.18, 0.032],
      [0, 0.29, -0.02],
      [0, topTipLocal.y, topTipLocal.z],
    ],
    [0.024, 0.022, 0.017, 0.013],
    bowWood,
    7,
    6,
  );
  tube(
    bow,
    "Arco_Inf",
    [
      [0, -0.045, 0],
      [0, -0.18, 0.032],
      [0, -0.29, -0.02],
      [0, botTipLocal.y, botTipLocal.z],
    ],
    [0.024, 0.022, 0.017, 0.013],
    bowWood,
    7,
    6,
  );
  // Gold serpent-head recurve tips
  ell(bow, "Ponta_Arco_Sup", [0, topTipLocal.y + 0.015, topTipLocal.z - 0.01], [0.02, 0.026, 0.028], gold, 6);
  ell(bow, "Ponta_Arco_Inf", [0, botTipLocal.y - 0.015, botTipLocal.z - 0.01], [0.02, 0.026, 0.028], gold, 6);

  // Articulated 2-segment bowstring stretched dynamically to nock point
  const stringGeo = new T.CylinderGeometry(0.0055, 0.0055, 1, 5);
  const cordaSup = addMesh(bow, "Corda_Sup", stringGeo, bowStringMat);
  const cordaInf = addMesh(bow, "Corda_Inf", stringGeo, bowStringMat);

  // Live projectile launch socket right at bow arrow-rest pointing straight along +Z
  grp(bow, "Arrow_Origin", [0, 0.018, 0.085]);

  // Visual nocked arrow (visible during bow draw, vanishes cleanly at releaseU when board spawns flying arrow!)
  const nockedArrow = grp(bow, "Flecha_Arco", [0, 0.018, -0.095]);
  rod(nockedArrow, "Haste_Flecha", [0, 0, 0], [0, 0, 0.48], 0.0085, 0.0085, arrowWood, 6);
  plate(
    nockedArrow,
    "Ponta_Flecha",
    [
      [0, 0.06],
      [0.022, -0.02],
      [0, -0.005],
      [-0.022, -0.02],
    ],
    0.008,
    gold,
    [0, 0, 0.49],
    [Math.PI / 2, 0, 0],
    0.002,
  );
  for (const rotZ of [0, Math.PI / 2]) {
    plate(
      nockedArrow,
      `Pena_Flecha_${rotZ > 0 ? "V" : "H"}`,
      [
        [-0.024, 0.04],
        [0.024, 0.04],
        [0.014, -0.05],
        [-0.014, -0.05],
      ],
      0.004,
      fletchMat,
      [0, 0, 0.055],
      [Math.PI / 2, rotZ, 0],
      0.001,
    );
  }

  // === HUMANOID LEGS WITH BRONZE GREAVES & SANDALS ===
  const legs: Record<"L" | "R", { hip: T.Group; knee: T.Group; foot: T.Group }> = {} as never;
  for (const s of [-1, 1]) {
    const tag = s === -1 ? "R" : "L";
    const hip = grp(core, `Medusa_Hip_${tag}`, [s * 0.1, -0.03, 0]);
    const knee = grp(hip, `Medusa_Knee_${tag}`, [0, -0.29, 0.02]);
    const foot = grp(knee, `Medusa_Foot_${tag}`, [0, -0.29, -0.01]);

    loft(
      hip,
      `Coxa_${tag}`,
      [
        { center: [0, 0, 0], rx: 0.086, ry: 0.088 },
        { center: [0, -0.145, 0.01], rx: 0.078, ry: 0.08 },
        { center: [0, -0.285, 0.02], rx: 0.062, ry: 0.064 },
      ],
      skin,
      9,
    );
    ell(knee, `Joelho_Bronze_${tag}`, [0, 0, 0.018], [0.064, 0.062, 0.064], gold, 8);
    loft(
      knee,
      `Greva_${tag}`,
      [
        { center: [0, -0.01, 0], rx: 0.062, ry: 0.064 },
        { center: [0, -0.145, -0.005], rx: 0.056, ry: 0.058 },
        { center: [0, -0.28, -0.01], rx: 0.048, ry: 0.052 },
      ],
      bronze,
      9,
    );
    ell(foot, `Sandalia_${tag}`, [0, -0.022, 0.045], [0.064, 0.036, 0.11], leather, 9);
    ell(foot, `Fivela_Pe_${tag}`, [0, -0.004, 0.072], [0.046, 0.016, 0.04], gold, 7);

    legs[tag] = { hip, knee, foot };
  }

  const animated: T.Object3D[] = [
    core,
    chest,
    head,
    jaw,
    arms.L.shoulder,
    arms.L.elbow,
    arms.L.hand,
    arms.R.shoulder,
    arms.R.elbow,
    arms.R.hand,
    bow,
    cordaSup,
    cordaInf,
    nockedArrow,
    legs.L.hip,
    legs.L.knee,
    legs.L.foot,
    legs.R.hip,
    legs.R.knee,
    legs.R.foot,
    ...snakes.flatMap((sk) => [sk.base, sk.mid, sk.tip]),
  ];
  const restPos = animated.map((n) => n.position.clone());
  const snakeBaseRest = snakes.map((sk) => sk.base.rotation.clone());
  const nockVec = new T.Vector3();

  const pose = (mode: string, u: number) => {
    animated.forEach((n, i) => {
      n.position.copy(restPos[i]);
      n.rotation.set(0, 0, 0);
      n.scale.set(1, 1, 1);
    });
    snakes.forEach((sk, i) => sk.base.rotation.copy(snakeBaseRest[i]));

    const cyc = u * TAU;
    const idle = mode === "Idle";
    const walk = mode === "Walk";
    const atk = mode === "Attack";
    const hit = mode === "Hit";
    const death = mode === "Death";

    const breath = idle ? Math.sin(cyc) : 0;
    // Archer attack envelope:
    // aim: raises bow cleanly facing +Z from u=0.14..0.68, returns smoothly to Idle(0) by u=1.
    // draw: pulls string smoothly to full draw at u=0.44..0.495, snaps forward on release at u=MEDUSA_RELEASE_U (0.50)!
    const aim = atk ? env(u, [[0, 0], [0.16, 1], [0.68, 1], [1, 0]]) : 0;
    const draw = atk
      ? env(u, [
          [0, 0],
          [0.14, 0.05],
          [0.44, 1],
          [0.492, 1],
          [0.525, 0],
          [1, 0],
        ])
      : 0;
    const releaseKick = atk ? env(u, [[0.49, 0], [0.55, 1], [0.76, 0], [1, 0]]) : 0;
    const recoil = hit ? env(u, [[0, 0], [0.28, 1], [0.62, 0.35], [1, 0]]) : 0;
    const kneel = death ? env(u, [[0, 0], [0.24, 1], [0.54, 0], [1, 0]]) : 0;
    const fall = death ? smooth01((u - 0.12) / 0.8) : 0;

    // Core poised archer stance; twists side-on during aim so left bow arm points straight down +Z!
    core.position.y +=
      (walk ? 0.032 * Math.abs(Math.sin(cyc)) : 0.014 * breath) -
      0.03 * aim -
      0.035 * recoil -
      0.15 * kneel -
      0.56 * fall;
    core.position.z += -0.04 * aim - 0.09 * recoil;
    core.rotation.set(
      0.03 - 0.04 * aim - 0.16 * recoil + 0.14 * kneel + 0.12 * fall,
      -0.54 * aim + (walk ? 0.08 * Math.sin(cyc) : 0) + 0.14 * recoil + 0.18 * fall,
      (walk ? 0.04 * Math.sin(cyc) : 0) + 1.44 * fall + 0.08 * recoil,
    );

    chest.rotation.set(
      0.03 + 0.025 * breath - 0.05 * aim - 0.18 * recoil - 0.06 * fall,
      -0.3 * aim + (walk ? -0.08 * Math.sin(cyc) : 0),
      -0.06 * fall,
    );

    // Head stays locked onto target (+Z) while body turns sideways into archer profile!
    head.rotation.set(
      -0.02 - 0.02 * breath + 0.05 * aim - 0.24 * recoil + 0.14 * fall,
      0.84 * aim + (idle ? 0.12 * Math.sin(cyc) : 0) + 0.16 * recoil,
      -0.14 * fall,
    );
    jaw.rotation.x = 0.03 + 0.18 * Math.max(draw * 0.5, releaseKick) + 0.22 * recoil + 0.2 * fall;

    // Left bow arm: rests at side in Idle, extends straight forward (+Z in world!) during aim!
    const lWalk = walk ? -Math.sin(cyc) : 0;
    arms.L.shoulder.rotation.set(
      -0.22 + 0.04 * breath + 0.22 * lWalk - 1.32 * aim + 0.08 * releaseKick + 0.34 * recoil - 0.65 * fall,
      0.12 - 0.1 * aim - 0.24 * fall,
      0.16 + 0.62 * aim + 0.34 * recoil - 0.56 * fall,
    );
    arms.L.elbow.rotation.set(
      -0.34 - 0.1 * Math.max(0, lWalk) + 0.24 * aim + 0.22 * fall,
      0,
      0,
    );
    arms.L.hand.rotation.set(0.08 + 0.1 * aim, 0, 0);
    // Align bow cleanly vertical & aimed straight down +Z when arm extends forward
    bow.rotation.set(
      0.34 + 1.12 * aim,
      0.18 - 0.18 * aim,
      -0.12 - 0.56 * aim - 0.45 * fall,
    );

    // Right draw arm: hangs poised near hip in Idle, reaches to bowstring & pulls cleanly back to cheek during draw!
    const rWalk = walk ? Math.sin(cyc) : 0;
    arms.R.shoulder.rotation.set(
      -0.2 - 0.04 * breath + 0.28 * rWalk - 1.24 * aim + 0.44 * draw + 0.26 * releaseKick + 0.38 * recoil - 1.05 * fall,
      -0.14 + 0.98 * aim - 0.62 * draw - 0.26 * releaseKick + 0.2 * fall,
      -0.16 - 0.42 * aim - 0.34 * draw - 0.18 * releaseKick - 0.32 * recoil + 0.36 * fall,
    );
    arms.R.elbow.rotation.set(
      -0.38 - 0.12 * Math.max(0, rWalk) - 0.68 * aim - 0.56 * draw + 0.38 * releaseKick - 0.2 * recoil + 0.4 * fall,
      0,
      0,
    );
    arms.R.hand.rotation.set(0.08 - 0.12 * draw, 0, 0);

    // Dynamic bowstring nock pull + visual arrow visibility (disappears right at MEDUSA_RELEASE_U!)
    const pullZ = -0.095 - draw * 0.24;
    nockVec.set(0, 0.018, pullZ);
    stretchSegmentLocal(cordaSup, topTipLocal, nockVec);
    stretchSegmentLocal(cordaInf, botTipLocal, nockVec);
    nockedArrow.position.set(0, 0.018, pullZ);
    const showArrow = atk && u >= 0.08 && u < MEDUSA_RELEASE_U;
    nockedArrow.scale.setScalar(showArrow ? 1 : 0.0001);

    // Seven articulated crown serpents — living undulating motion in Idle/Walk, aggressive forward hiss on Attack, limp in Death!
    for (let i = 0; i < snakes.length; i++) {
      const sk = snakes[i];
      const w1 = idle || walk ? Math.sin(cyc + sk.phase) : 0;
      const w2 = idle || walk ? Math.cos(cyc * 2 + sk.phase) : 0;
      const hiss = draw * 0.6 + releaseKick;
      sk.base.rotation.x += 0.14 * w1 + 0.28 * hiss - 0.25 * recoil + 0.32 * fall;
      sk.base.rotation.y += 0.18 * w2 + 0.15 * recoil;
      sk.base.rotation.z += 0.12 * Math.cos(cyc + sk.phase) * (idle || walk ? 1 : 0) + (i % 2 ? 0.35 : -0.35) * fall;

      sk.mid.rotation.set(
        0.24 + 0.2 * Math.sin(cyc + sk.phase - 0.8) * (idle || walk ? 1 : 0) + 0.34 * hiss - 0.18 * recoil + 0.25 * fall,
        0.24 * Math.cos(cyc + sk.phase - 0.6) * (idle || walk ? 1 : 0),
        0.16 * w1,
      );
      sk.tip.rotation.set(
        0.28 - 0.16 * w1 - 0.25 * hiss + 0.22 * recoil + 0.2 * fall,
        -0.2 * w2,
        0,
      );
    }

    // Stalking stride legs
    for (const [idx, tag] of (["R", "L"] as const).entries()) {
      const s = tag === "R" ? -1 : 1;
      const g = walk ? Math.sin(cyc + idx * Math.PI) : 0;
      const lift = walk ? Math.max(0, Math.cos(cyc + idx * Math.PI)) : 0;
      const stance = tag === "L" ? 0.2 * aim : -0.18 * aim;
      legs[tag].hip.rotation.set(
        -0.08 - 0.44 * g - stance + 0.14 * recoil + (tag === "R" ? 0.08 : -0.22) * fall,
        s * 0.08,
        s * 0.05 + (tag === "R" ? 0.15 : -0.22) * fall,
      );
      legs[tag].knee.rotation.set(
        0.14 + 0.52 * lift + 0.12 * aim + 0.32 * kneel + 0.14 * fall,
        0,
        0,
      );
      legs[tag].foot.rotation.set(-0.06 + 0.16 * g - 0.18 * lift + 0.16 * fall, 0, -s * 0.04);
    }
  };

  const clips = bakeCharacterClips(root, core, animated, pose, {
    Idle: 2.5,
    Walk: 1.02,
    Attack: 1.16,
    Hit: 0.48,
    Death: 1.36,
  });

  return {
    root,
    clips,
    strikeNodeName: "Arrow_Origin",
    releaseNodeName: "Flecha_Arco",
  };
}
