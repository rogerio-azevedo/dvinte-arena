// Troll das Ruínas (troll) — Large 2x2 stylized KayKit-inspired low-poly miniature.
// Gaunt, deeply hunched arched-back giant with extra-long gangly arms, oversized clawed hands,
// hooked long troll nose, wild mossy hair crest, and sweeping claw arc (distinct from Ogro Racha-Pedra).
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
  tube,
  type BakedModelResult,
} from "./lib";

export function buildTroll(): BakedModelResult {
  const skin = mat("Pele musgo-esmeralda", 0x4b744a, { roughness: 0.86 });
  const skinDark = mat("Sombra pantanosa", 0x2f4b35, { roughness: 0.9 });
  const skinLight = mat("Líquen pálido", 0x769a63, { roughness: 0.86 });
  const wart = mat("Verruga pedregosa", 0x3b593c, { roughness: 0.92 });
  const hair = mat("Crina musgo-carvão", 0x242e25, { roughness: 0.94 });
  const clawMat = mat("Garra marfim sujo", 0xdfd4b4, { roughness: 0.72 });
  const clawTip = mat("Ponta de garra", 0x4a4538, { roughness: 0.68 });
  const cloth = mat("Tanga de ruína", 0x5c4634, { roughness: 0.92 });
  const clothDark = mat("Pano rasgado", 0x3b2d22, { roughness: 0.94 });
  const rope = mat("Corda trançada", 0x8d7454, { roughness: 0.9 });
  const rust = metalMat("Grilhão enferrujado", 0x5d4a3f, 0.72, 0.45);
  const eyeGlow = glowMat("Olho sulfuroso", 0xffe24f, 0xdba014, 1.15);
  const socket = mat("Órbita funda", 0x1d261d, { roughness: 0.94 });

  const root = new T.Group();
  root.name = "Root";

  // Tall gaunt lanky proportions (will be scaled to targetHeight 1.84 u)
  const core = grp(root, "Troll_Core", [0, 0.92, -0.05]);
  const spine = grp(core, "Troll_Spine", [0, 0.16, 0.04]);
  const chest = grp(spine, "Troll_Chest", [0, 0.3, 0.1]);
  const head = grp(chest, "Troll_Head", [0, 0.36, 0.24]);
  const jaw = grp(head, "Troll_Jaw", [0, -0.085, 0.08]);

  // === GAUNT PELVIS & TATTERED RUIN LOINCLOTH ===
  loft(
    core,
    "Pelve_Esguia",
    [
      { center: [0, -0.06, 0], rx: 0.21, ry: 0.16 },
      { center: [0, 0.06, 0.01], rx: 0.225, ry: 0.175 },
      { center: [0, 0.17, 0.02], rx: 0.18, ry: 0.14 },
    ],
    skinDark,
    12,
  );
  // Twisted ruin rope belt
  addMesh(
    core,
    "Cinto_Corda",
    new T.TorusGeometry(0.195, 0.032, 6, 14),
    rope,
    [0, 0.13, 0.02],
    [Math.PI / 2, 0.06, 0],
    [1.1, 0.88, 1],
  );
  // Asymmetric tattered ruin loincloth flaps
  plate(
    core,
    "Tanga_Frente",
    [
      [-0.14, 0.11],
      [0.14, 0.11],
      [0.16, -0.14],
      [0.07, -0.27],
      [-0.01, -0.18],
      [-0.11, -0.29],
      [-0.17, -0.13],
    ],
    0.024,
    cloth,
    [0, 0.01, 0.175],
    [0.12, 0, 0],
    0.006,
  );
  plate(
    core,
    "Tanga_Tras",
    [
      [-0.16, 0.11],
      [0.16, 0.11],
      [0.17, -0.16],
      [0.04, -0.25],
      [-0.08, -0.19],
      [-0.17, -0.24],
    ],
    0.024,
    clothDark,
    [0, 0.01, -0.165],
    [-0.16, 0, 0],
    0.006,
  );

  // === LEAN SINEWY WAIST & DEEPLY ARCHED HUNCHED BACK ===
  // Notice narrow sucked-in abdomen (opposite of Ogre's barrel belly!)
  loft(
    spine,
    "Cintura_Esguia",
    [
      { center: [0, -0.02, 0], rx: 0.175, ry: 0.135 },
      { center: [0, 0.14, 0.04], rx: 0.16, ry: 0.13, ridge: 0.04 },
      { center: [0, 0.3, 0.09], rx: 0.21, ry: 0.165, ridge: 0.06 },
    ],
    skin,
    12,
  );
  // Prominent rib/belly hollows on front
  for (let i = 0; i < 3; i++) {
    ell(spine, `Costela_V_${i}`, [0, 0.12 + i * 0.07, 0.165 + i * 0.022], [0.155 + i * 0.015, 0.028, 0.045], skinLight, 8, [0.18, 0, 0]);
  }
  // Bony spine knobs down the lean lower back
  for (let i = 0; i < 3; i++) {
    ell(spine, `Vertebra_${i}`, [0, 0.06 + i * 0.095, -0.125 + i * 0.015], [0.045, 0.038, 0.062], wart, 7);
  }

  // Arched hunchback ribcage & high sloping shoulders
  loft(
    chest,
    "Torax_Arqueado",
    [
      { center: [0, -0.02, 0], rx: 0.21, ry: 0.165 },
      { center: [0, 0.16, 0.04], rx: 0.295, ry: 0.22, ridge: 0.09 },
      { center: [0, 0.32, 0.02], rx: 0.31, ry: 0.25, ridge: 0.13 },
      { center: [0, 0.44, -0.04], rx: 0.22, ry: 0.21 },
    ],
    skin,
    13,
  );
  // Massive unmistakable dorsal hunch mass + rocky moss warts (reads in monochrome!)
  ell(chest, "Corcunda_Dorsal", [0, 0.36, -0.12], [0.265, 0.215, 0.225], skinDark, 11, [-0.24, 0, 0]);
  for (const [wx, wy, wz, wr] of [
    [-0.14, 0.43, -0.18, 0.065],
    [0.12, 0.46, -0.14, 0.058],
    [0.0, 0.5, -0.08, 0.072],
    [-0.2, 0.28, -0.16, 0.052],
    [0.18, 0.32, -0.17, 0.048],
  ] as Array<[number, number, number, number]>) {
    ell(chest, `Verruga_${wx}_${wy}`, [wx, wy, wz], [wr, wr * 0.82, wr * 0.9], wart, 7);
  }
  // Sharp protruding collarbones
  for (const s of [-1, 1]) {
    rod(chest, `Clavicula_${s}`, [0, 0.32, 0.19], [s * 0.28, 0.34, 0.07], 0.034, 0.042, skinLight, 7);
  }

  // === ICONIC TROLL HEAD (LONG HOOKED NOSE, JAGGED MANE, UNDERBITE FANGS) ===
  ell(head, "Cranio_Troll", [0, 0.06, -0.01], [0.165, 0.175, 0.17], skin, 12);
  ell(head, "Arco_Sobran", [0, 0.105, 0.13], [0.145, 0.046, 0.068], skinDark, 9, [0.22, 0, 0]);
  // ICONIC LONG HOOKED/BULBOUS TROLL NOSE (unmistakable silhouette!)
  tube(
    head,
    "Nariz_Gancho",
    [
      [0, 0.075, 0.155],
      [0, 0.025, 0.275],
      [0, -0.055, 0.31],
      [0, -0.095, 0.265],
    ],
    [0.048, 0.042, 0.048, 0.028],
    skinLight,
    8,
    7,
  );
  // Wild spiky dark-moss hair crest sweeping back from forehead & crown
  for (let i = 0; i < 7; i++) {
    const off = (i - 3) * 0.058;
    const h = 0.21 + (3 - Math.abs(i - 3)) * 0.032;
    tube(
      head,
      `Crina_${i}`,
      [
        [off * 0.7, 0.15, 0.05 - Math.abs(off) * 0.4],
        [off * 1.1, h + 0.04, -0.11],
        [off * 1.35, h - 0.06, -0.32],
      ],
      [0.056, 0.042, 0.008],
      hair,
      7,
      6,
    );
  }
  for (const s of [-1, 1]) {
    // Deep sockets + sulfurous glowing eyes
    ell(head, `Orbita_T_${s}`, [s * 0.068, 0.068, 0.145], [0.042, 0.03, 0.024], socket, 8);
    ell(head, `Olho_T_${s}`, [s * 0.068, 0.068, 0.164], [0.025, 0.018, 0.014], eyeGlow, 8);
    // Long angular pointed ears swept backward
    tube(
      head,
      `Orelha_T_${s}`,
      [
        [s * 0.145, 0.065, -0.01],
        [s * 0.27, 0.11, -0.09],
        [s * 0.37, 0.135, -0.19],
      ],
      [0.044, 0.03, 0.005],
      skinDark,
      7,
      6,
      0.65,
    );
  }
  // Jutting underbite jaw & crooked tusks
  ell(jaw, "Mandibula_T", [0, -0.025, 0.068], [0.125, 0.062, 0.112], skinDark, 10);
  for (const [fx, fh] of [
    [-0.072, 0.095],
    [-0.028, 0.052],
    [0.028, 0.058],
    [0.072, 0.098],
  ]) {
    tube(
      jaw,
      `Presa_T_${fx}`,
      [
        [fx, 0.008, 0.14],
        [fx * 1.08, 0.008 + fh * 0.6, 0.162],
        [fx * 0.96, 0.008 + fh, 0.154],
      ],
      [0.022, 0.014, 0.003],
      clawMat,
      5,
      5,
    );
  }

  // === MASSIVELY ELONGATED GANGLY ARMS & OVERSIZED CLAWED HANDS ===
  // Arms hang down near knee level in rest pose!
  const arms: Record<"L" | "R", { shoulder: T.Group; elbow: T.Group; hand: T.Group }> = {} as never;
  for (const s of [-1, 1]) {
    const tag = s === -1 ? "R" : "L";
    const shoulder = grp(chest, `Troll_Shoulder_${tag}`, [s * 0.35, 0.31, 0.02]);
    const elbow = grp(shoulder, `Troll_Elbow_${tag}`, [0, -0.49, 0]);
    const hand = grp(elbow, `Troll_Hand_${tag}`, [0, -0.53, 0]);

    // Knobby gangly shoulder + sinewy extra-long upper arm
    ell(shoulder, `Ombro_T_${tag}`, [0, 0, 0], [0.112, 0.105, 0.108], skinDark, 9);
    loft(
      shoulder,
      `Braco_Longo_${tag}`,
      [
        { center: [0, -0.02, 0], rx: 0.098, ry: 0.095 },
        { center: [0, -0.24, 0.012], rx: 0.088, ry: 0.085 },
        { center: [0, -0.48, 0], rx: 0.078, ry: 0.078 },
      ],
      skin,
      10,
    );
    ell(elbow, `Cotovelo_T_${tag}`, [0, 0, -0.012], [0.086, 0.084, 0.09], wart, 9);
    // Extra-long muscular forearm widening toward giant wrist
    loft(
      elbow,
      `Antebraco_Longo_${tag}`,
      [
        { center: [0, -0.02, 0], rx: 0.078, ry: 0.078 },
        { center: [0, -0.28, 0.015], rx: 0.096, ry: 0.09 },
        { center: [0, -0.52, 0.01], rx: 0.105, ry: 0.092 },
      ],
      skin,
      10,
    );
    // Broken rusted ruin shackle on the left wrist (asymmetrical silhouette detail, NO weapon!)
    if (tag === "L") {
      addMesh(elbow, "Grilhao_Pulso", new T.TorusGeometry(0.118, 0.026, 6, 12), rust, [0, -0.45, 0.01], [Math.PI / 2, 0.1, 0]);
      addMesh(elbow, "Elo_Corrente_1", new T.TorusGeometry(0.052, 0.016, 5, 10), rust, [0.145, -0.48, 0.01], [0, 0.3, 0.4]);
    }

    // MASSIVE OVERSIZED TROLL HAND + 4 GIANT CURVED RAZOR CLAWS!
    ell(hand, `Palma_Grande_${tag}`, [0, -0.08, 0.015], [0.145, 0.125, 0.088], skinLight, 10);
    for (const [fi, fx] of [-0.105, -0.036, 0.036, 0.105].entries()) {
      const len = fi === 1 || fi === 2 ? 0.32 : 0.26;
      ell(hand, `No_Dedo_${tag}_${fi}`, [fx, -0.165, 0.035], [0.036, 0.034, 0.038], wart, 6);
      tube(
        hand,
        `Dedo_T_${tag}_${fi}`,
        [
          [fx, -0.155, 0.03],
          [fx * 1.12, -0.155 - len * 0.45, 0.095],
          [fx * 1.15, -0.155 - len * 0.78, 0.17],
        ],
        [0.036, 0.032, 0.026],
        skin,
        6,
        6,
      );
      tube(
        hand,
        `Garra_T_${tag}_${fi}`,
        [
          [fx * 1.15, -0.155 - len * 0.75, 0.165],
          [fx * 1.12, -0.155 - len * 1.05, 0.235],
          [fx * 1.02, -0.155 - len * 1.25, 0.215],
        ],
        [0.028, 0.018, 0.003],
        fi % 2 ? clawMat : clawTip,
        6,
        6,
      );
    }
    // Giant opposable thumb claw
    tube(
      hand,
      `Polegar_T_${tag}`,
      [
        [-s * 0.125, -0.08, 0.03],
        [-s * 0.195, -0.16, 0.11],
        [-s * 0.16, -0.25, 0.165],
      ],
      [0.038, 0.026, 0.004],
      clawMat,
      6,
      6,
    );

    arms[tag] = { shoulder, elbow, hand };
  }

  // Strike marker right at the giant right claw tips
  const strikeTip = grp(arms.R.hand, "Strike_Tip", [0, -0.52, 0.24]);
  void strikeTip;

  // === LONG KNOBBY LEGS & SPLAYED CLAWED FEET ===
  const legs: Record<"L" | "R", { hip: T.Group; knee: T.Group; foot: T.Group }> = {} as never;
  for (const s of [-1, 1]) {
    const tag = s === -1 ? "R" : "L";
    const hip = grp(core, `Troll_Hip_${tag}`, [s * 0.165, -0.04, 0]);
    const knee = grp(hip, `Troll_Knee_${tag}`, [0, -0.45, 0.05]);
    const foot = grp(knee, `Troll_Foot_${tag}`, [0, -0.43, -0.04]);

    loft(
      hip,
      `Coxa_T_${tag}`,
      [
        { center: [0, 0, 0], rx: 0.115, ry: 0.115 },
        { center: [0, -0.22, 0.025], rx: 0.105, ry: 0.105 },
        { center: [0, -0.44, 0.045], rx: 0.088, ry: 0.09 },
      ],
      skin,
      10,
    );
    ell(knee, `Joelho_T_${tag}`, [0, 0, 0.025], [0.102, 0.096, 0.105], wart, 9);
    loft(
      knee,
      `Canela_T_${tag}`,
      [
        { center: [0, -0.02, 0], rx: 0.09, ry: 0.092 },
        { center: [0, -0.21, -0.02], rx: 0.084, ry: 0.086 },
        { center: [0, -0.42, -0.035], rx: 0.076, ry: 0.08 },
      ],
      skinDark,
      10,
    );

    // Broad splay-toed clawed troll foot
    ell(foot, `Pe_T_${tag}`, [0, -0.015, 0.055], [0.118, 0.052, 0.155], skin, 10);
    for (const tx of [-0.082, 0, 0.082]) {
      tube(
        foot,
        `Dedo_Pe_T_${tag}_${tx}`,
        [
          [tx * 0.78, -0.022, 0.135],
          [tx * 1.15, -0.032, 0.245],
          [tx * 1.2, -0.048, 0.295],
        ],
        [0.034, 0.022, 0.004],
        clawMat,
        5,
        5,
      );
    }

    legs[tag] = { hip, knee, foot };
  }

  const animated: T.Object3D[] = [
    core,
    spine,
    chest,
    head,
    jaw,
    arms.L.shoulder,
    arms.L.elbow,
    arms.L.hand,
    arms.R.shoulder,
    arms.R.elbow,
    arms.R.hand,
    legs.L.hip,
    legs.L.knee,
    legs.L.foot,
    legs.R.hip,
    legs.R.knee,
    legs.R.foot,
  ];
  const restPos = animated.map((n) => n.position.clone());

  const pose = (mode: string, u: number) => {
    animated.forEach((n, i) => {
      n.position.copy(restPos[i]);
      n.rotation.set(0, 0, 0);
    });

    const cyc = u * TAU;
    const idle = mode === "Idle";
    const walk = mode === "Walk";
    const atk = mode === "Attack";
    const hit = mode === "Hit";
    const death = mode === "Death";

    const breath = idle ? Math.sin(cyc) : 0;
    const windup = atk ? env(u, [[0, 0], [0.3, 1], [0.46, 0], [1, 0]]) : 0;
    const swipe = atk ? env(u, [[0, 0], [0.32, 0], [0.465, 1], [0.65, 0.52], [1, 0]]) : 0;
    const followL = atk ? env(u, [[0, 0], [0.48, 0], [0.66, 0.85], [1, 0]]) : 0;
    const recoil = hit ? env(u, [[0, 0], [0.28, 1], [0.6, 0.35], [1, 0]]) : 0;
    const fall = death ? smooth01((u - 0.1) / 0.8) : 0;
    const kneel = death ? env(u, [[0, 0], [0.26, 1], [0.55, 0], [1, 0]]) : 0;

    // Core hunched predator stance; collapses flat onto its side in Death so pelvis, legs, and arms settle on y = 0.
    core.position.y +=
      (walk ? 0.042 * Math.abs(Math.sin(cyc)) : 0.02 * breath) -
      0.08 * windup -
      0.04 * swipe -
      0.05 * recoil -
      0.16 * kneel -
      0.74 * fall;
    core.position.z += -0.14 * windup + 0.34 * swipe - 0.12 * recoil;
    core.rotation.set(
      0.1 - 0.12 * windup + 0.2 * swipe - 0.18 * recoil + 0.18 * kneel + 0.16 * fall,
      -0.44 * windup + 0.42 * swipe - 0.22 * followL + (walk ? 0.12 * Math.sin(cyc) : 0) + 0.16 * recoil + 0.2 * fall,
      (walk ? 0.065 * Math.sin(cyc) : 0) + 1.44 * fall + 0.1 * recoil,
    );

    // Deeply arched troll spine & hunch (un-arches slightly as he collapses sideways)
    spine.rotation.set(
      0.24 + 0.03 * breath - 0.15 * windup + 0.18 * swipe - 0.2 * recoil - 0.14 * fall,
      -0.22 * windup + 0.24 * swipe,
      -0.08 * fall,
    );
    chest.rotation.set(
      0.26 + 0.04 * breath - 0.22 * windup + 0.28 * swipe - 0.24 * recoil - 0.16 * fall,
      -0.46 * windup + 0.44 * swipe - 0.26 * followL + (walk ? -0.12 * Math.sin(cyc) : 0),
      -0.1 * windup + 0.1 * swipe - 0.1 * fall,
    );

    // Forward-slung troll head & roaring underbite jaw
    head.rotation.set(
      -0.36 - 0.05 * breath - 0.16 * windup + 0.18 * swipe - 0.28 * recoil + 0.16 * fall,
      0.28 * windup - 0.22 * swipe + (idle ? 0.12 * Math.sin(cyc * 0.5) : 0) + 0.2 * recoil,
      0.05 * breath - 0.18 * fall,
    );
    jaw.rotation.x = 0.08 + 0.46 * Math.max(windup * 0.7, swipe) + 0.25 * recoil + 0.34 * fall;

    // Right arm — MASSIVE WIDE SWEEPING CLAW ARC peaking straight forward at u ≈ 0.465;
    // In Death (rolled onto right side via core.rotation.z = +1.44), right arm extends FORWARD (+Z, parallel to ground)
    // so the massive clawed hand lies flat ahead of him instead of propping his torso in the air!
    const rWalk = walk ? Math.sin(cyc) : 0;
    arms.R.shoulder.rotation.set(
      -0.38 + 0.06 * breath + 0.36 * rWalk - 1.55 * windup - 1.38 * swipe + 0.42 * recoil - 1.12 * fall,
      -0.18 - 0.58 * windup + 0.52 * swipe + 0.22 * fall,
      -0.22 - 0.78 * windup + 0.28 * swipe - 0.35 * recoil + 0.42 * fall,
    );
    arms.R.elbow.rotation.set(
      -0.55 - 0.05 * breath - 0.16 * Math.max(0, rWalk) - 0.32 * windup + 0.48 * swipe - 0.18 * recoil + 0.38 * fall,
      0,
      0,
    );
    arms.R.hand.rotation.set(0.18 - 0.35 * windup + 0.45 * swipe - 0.12 * fall, 0, -0.1 * swipe);

    // Left arm — long gangly balance arm; drapes forward across chest onto the floor in Death!
    const lWalk = walk ? -Math.sin(cyc) : 0;
    arms.L.shoulder.rotation.set(
      -0.44 - 0.05 * breath + 0.36 * lWalk + 0.35 * windup - 0.95 * followL + 0.38 * recoil - 0.65 * fall,
      0.18 + 0.25 * windup - 0.42 * followL - 0.24 * fall,
      0.24 + 0.24 * windup + 0.16 * swipe + 0.42 * recoil - 0.58 * fall,
    );
    arms.L.elbow.rotation.set(
      -0.62 - 0.14 * Math.max(0, lWalk) - 0.22 * windup + 0.24 * followL + 0.25 * fall,
      0,
      0,
    );
    arms.L.hand.rotation.set(0.16 + 0.3 * followL, 0, 0);

    // Knobby bowed legs with loping gait; relax flat along ground plane in Death
    for (const [idx, tag] of (["R", "L"] as const).entries()) {
      const s = tag === "R" ? -1 : 1;
      const g = walk ? Math.sin(cyc + idx * Math.PI) : 0;
      const lift = walk ? Math.max(0, Math.cos(cyc + idx * Math.PI)) : 0;
      const step = tag === "L" ? 0.32 * swipe - 0.12 * windup : -0.24 * swipe + 0.16 * windup;
      legs[tag].hip.rotation.set(
        -0.24 - 0.46 * g - step + 0.16 * recoil + (tag === "R" ? 0.08 : -0.28) * fall,
        s * 0.12,
        s * 0.1 + (tag === "R" ? 0.18 : -0.24) * fall,
      );
      legs[tag].knee.rotation.set(
        0.34 + 0.48 * lift + (tag === "L" ? 0.22 * swipe : 0.12 * windup) + 0.32 * kneel + 0.18 * fall,
        0,
        0,
      );
      legs[tag].foot.rotation.set(-0.12 + 0.16 * g - 0.2 * lift + 0.18 * fall, 0, -s * 0.08);
    }
  };

  const clips = bakeCharacterClips(root, core, animated, pose, {
    Idle: 2.4,
    Walk: 1.06,
    Attack: 1.16,
    Hit: 0.52,
    Death: 1.38,
  });

  return { root, clips, strikeNodeName: "Strike_Tip" };
}
