// Harpia (harpy) — Medium 1x1 stylized KayKit-inspired low-poly miniature.
// Humanoid female upper torso with windswept feathered hair, broad articulated raptor wings,
// digitigrade bird-of-prey talons, and a gnarled bone-and-ironwood club matching SRD melee attack.
// Includes visual flight/hover cycle in Walk without altering movement or flight rules.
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

export function buildHarpy(): BakedModelResult {
  const skin = mat("Pele cinza-rosada", 0xc8a38c, { roughness: 0.8 });
  const skinShadow = mat("Sombra pele", 0x9b7665, { roughness: 0.84 });
  const hairMat = mat("Cabelo emplumado", 0x3b2333, { roughness: 0.88 });
  const featherPrimary = mat("Pena primária ardósia", 0x43364f, { roughness: 0.84 });
  const featherCovert = mat("Pena cobertura bronze", 0x875842, { roughness: 0.86 });
  const featherTip = mat("Ponta de pena marfim", 0xe5d3ae, { roughness: 0.82 });
  const cloth = mat("Farrapos ameixa", 0x522536, { roughness: 0.9 });
  const leather = mat("Couro escuro", 0x3b241c, { roughness: 0.84 });
  const bronze = metalMat("Bronze gasto", 0xc79447, 0.44, 0.58);
  const legScale = mat("Escama de ave", 0x8f6b43, { roughness: 0.78 });
  const talonMat = mat("Garras de rapina", 0x241d20, { roughness: 0.48, metalness: 0.12 });
  const wood = mat("Madeira nodoso", 0x5c3a22, { roughness: 0.88 });
  const bone = mat("Osso polido", 0xeadcc0, { roughness: 0.7 });
  const eyeSocket = mat("Sombra ocular", 0x2b1824, { roughness: 0.9 });
  const eyeGlow = glowMat("Olho âmbar claro", 0xffe26b, 0xe8a825, 1.05);

  const root = new T.Group();
  root.name = "Root";

  const core = grp(root, "Harpy_Core", [0, 0.66, 0]);
  const chest = grp(core, "Harpy_Chest", [0, 0.14, 0.01]);
  const head = grp(chest, "Harpy_Head", [0, 0.37, 0.03]);
  const jaw = grp(head, "Harpy_Jaw", [0, -0.068, 0.045]);
  const tailFan = grp(core, "Harpy_TailFan", [0, 0.02, -0.14]);

  // === PELVIS, FEATHERED LOIN-SKIRT & TAIL-FEATHER FAN ===
  loft(
    core,
    "Quadril_Harpia",
    [
      { center: [0, -0.05, 0], rx: 0.145, ry: 0.12 },
      { center: [0, 0.05, 0], rx: 0.165, ry: 0.135 },
      { center: [0, 0.14, 0], rx: 0.132, ry: 0.105 },
    ],
    cloth,
    10,
  );
  addMesh(
    core,
    "Cinto_Harpia",
    new T.TorusGeometry(0.142, 0.024, 6, 14),
    leather,
    [0, 0.115, 0.005],
    [Math.PI / 2, 0, 0],
    [1.06, 0.88, 1],
  );
  ell(core, "Fivela_Bronze", [0, 0.115, 0.138], [0.038, 0.032, 0.018], bronze, 8);
  // Tattered asymmetrical cloth & feather loin-wraps
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    const x = Math.sin(a) * 0.145;
    const z = Math.cos(a) * 0.125;
    plate(
      core,
      `Tira_Saia_${i}`,
      [
        [-0.045, 0.08],
        [0.045, 0.08],
        [0.035, -0.12],
        [0, -0.17],
        [-0.042, -0.1],
      ],
      0.014,
      i % 2 === 0 ? cloth : featherCovert,
      [x, 0.02, z],
      [Math.cos(a) * 0.22, a, -Math.sin(a) * 0.16],
      0.003,
    );
  }
  // Short avian tail-feather fan for flight balance
  for (let i = -2; i <= 2; i++) {
    plate(
      tailFan,
      `Pena_Cauda_${i}`,
      [
        [-0.032, 0.02],
        [0.032, 0.02],
        [0.04, -0.22],
        [0, -0.29],
        [-0.04, -0.22],
      ],
      0.012,
      i % 2 === 0 ? featherPrimary : featherTip,
      [i * 0.038, -0.02, -0.04 - Math.abs(i) * 0.01],
      [-1.08, i * 0.18, 0],
      0.003,
    );
  }

  // === SLENDER HUMANOID UPPER TORSO & BRONZE-CLASPED HARNESS ===
  loft(
    chest,
    "Torso_Harpia",
    [
      { center: [0, -0.01, 0], rx: 0.125, ry: 0.1 },
      { center: [0, 0.12, 0.015], rx: 0.165, ry: 0.128 },
      { center: [0, 0.26, 0.015], rx: 0.188, ry: 0.132 },
      { center: [0, 0.34, 0.005], rx: 0.118, ry: 0.098 },
    ],
    skin,
    12,
  );
  // Draped plum bodice / crossed leather harness
  plate(
    chest,
    "Corpete_Frontal",
    [
      [-0.145, 0.27],
      [0, 0.22],
      [0.145, 0.27],
      [0.12, 0.04],
      [0, -0.02],
      [-0.12, 0.04],
    ],
    0.024,
    cloth,
    [0, 0.02, 0.118],
    [-0.06, 0, 0],
    0.006,
  );
  rod(chest, "Alca_Esq", [0.12, 0.32, 0.06], [0.06, 0.12, 0.13], 0.022, 0.02, leather, 6);
  rod(chest, "Alca_Dir", [-0.12, 0.32, 0.06], [-0.06, 0.12, 0.13], 0.022, 0.02, leather, 6);
  ell(chest, "Broche_Peito", [0, 0.21, 0.135], [0.04, 0.036, 0.018], bronze, 8);
  // Neck column & feathered collar accents
  rod(chest, "Pescoco", [0, 0.32, 0.01], [0, 0.4, 0.03], 0.062, 0.056, skin, 8);
  for (const s of [-1, 1]) {
    ell(chest, `Colar_Plumas_${s}`, [s * 0.145, 0.31, -0.02], [0.095, 0.055, 0.09], featherCovert, 8);
  }

  // === HUMANOID HEAD WITH WINDSWEPT FEATHERED HAIR ===
  ell(head, "Cranio_Harpia", [0, 0.07, 0], [0.132, 0.142, 0.135], skin, 11);
  ell(head, "Nariz_Harpia", [0, 0.04, 0.135], [0.022, 0.034, 0.024], skinShadow, 7);
  ell(head, "Cabelo_Topo", [0, 0.135, -0.025], [0.148, 0.112, 0.145], hairMat, 10);
  // Sweeping wild locks & temple feathers
  for (let i = 0; i < 7; i++) {
    const spread = (i - 3) * 0.055;
    const side = Math.abs(spread);
    tube(
      head,
      `Mecha_Cabelo_${i}`,
      [
        [spread, 0.15 - side * 0.18, -0.02 - side * 0.12],
        [spread * 1.45, 0.08 - side * 0.1, -0.15],
        [spread * 1.85, -0.05, -0.25 + side * 0.08],
      ],
      [0.044, 0.034, 0.008],
      i % 2 === 0 ? hairMat : featherPrimary,
      6,
      5,
      0.65,
    );
  }
  for (const s of [-1, 1]) {
    ell(head, `Sombra_Olho_${s}`, [s * 0.054, 0.074, 0.115], [0.036, 0.022, 0.018], eyeSocket, 8);
    ell(head, `Olho_${s}`, [s * 0.055, 0.074, 0.128], [0.022, 0.016, 0.012], eyeGlow, 8);
    // Pointed swept ear-feathers
    tube(
      head,
      `Orelha_Pluma_${s}`,
      [
        [s * 0.12, 0.075, 0.0],
        [s * 0.2, 0.115, -0.06],
        [s * 0.25, 0.135, -0.12],
      ],
      [0.028, 0.02, 0.005],
      featherTip,
      5,
      5,
      0.55,
    );
  }
  ell(jaw, "Queixo_Harpia", [0, -0.012, 0.038], [0.072, 0.042, 0.068], skin, 8);

  // === BROAD ARTICULATED RAPTOR WINGS (2-SEGMENT INNER + OUTER PRIMARY FAN) ===
  const wings: Record<"L" | "R", { inner: T.Group; outer: T.Group }> = {} as never;
  for (const s of [-1, 1]) {
    const tag = s === -1 ? "R" : "L";
    const inner = grp(chest, `Harpy_WingInner_${tag}`, [s * 0.12, 0.27, -0.1]);
    const outer = grp(inner, `Harpy_WingOuter_${tag}`, [s * 0.36, 0.14, -0.06]);

    // Wing humerus spar + warm bronze coverts + secondary feathers
    rod(inner, `Osso_Asa_Int_${tag}`, [0, 0, 0], [s * 0.36, 0.14, -0.06], 0.052, 0.038, featherCovert, 7);
    for (let j = 0; j < 5; j++) {
      const f = j / 4;
      const fx = s * (0.06 + f * 0.28);
      const fy = 0.02 + f * 0.11;
      const fz = -0.02 - f * 0.04;
      plate(
        inner,
        `Pena_Secundaria_${tag}_${j}`,
        [
          [-0.046, 0.04],
          [0.046, 0.04],
          [0.052, -0.26 - f * 0.08],
          [0, -0.35 - f * 0.09],
          [-0.052, -0.26 - f * 0.08],
        ],
        0.015,
        j % 2 === 0 ? featherCovert : featherPrimary,
        [fx, fy, fz],
        [-0.18, s * 0.14, s * (0.1 + f * 0.18)],
        0.003,
      );
    }

    // Outer wing hand-spar + 6 sweeping splayed primary feathers with ivory tips
    rod(outer, `Osso_Asa_Ext_${tag}`, [0, 0, 0], [s * 0.42, 0.07, -0.03], 0.036, 0.016, featherCovert, 7);
    for (let j = 0; j < 6; j++) {
      const f = j / 5;
      const len = 0.38 + f * 0.22;
      const px = s * (0.04 + f * 0.35);
      const py = 0.01 + f * 0.055;
      const pz = -0.01 - f * 0.025;
      // Dark base primary vane
      plate(
        outer,
        `Pena_Primaria_${tag}_${j}`,
        [
          [-0.04, 0.03],
          [0.04, 0.03],
          [0.042, -len * 0.65],
          [0, -len],
          [-0.042, -len * 0.65],
        ],
        0.013,
        j % 2 === 0 ? featherPrimary : featherCovert,
        [px, py, pz],
        [-0.14 + f * 0.06, s * (0.1 + f * 0.14), s * (0.22 + f * 0.68)],
        0.002,
      );
      // Ivory-cream tip accent on outer primaries
      if (j >= 2) {
        plate(
          outer,
          `Ponta_Primaria_${tag}_${j}`,
          [
            [-0.03, -len * 0.62],
            [0.03, -len * 0.62],
            [0, -len * 1.02],
          ],
          0.015,
          featherTip,
          [px, py, pz],
          [-0.14 + f * 0.06, s * (0.1 + f * 0.14), s * (0.22 + f * 0.68)],
          0.002,
        );
      }
    }

    wings[tag] = { inner, outer };
  }

  // === SLENDER HUMANOID ARMS WITH TALONED HANDS & GNARLED CLUB ===
  const arms: Record<"L" | "R", { shoulder: T.Group; elbow: T.Group; hand: T.Group }> = {} as never;
  for (const s of [-1, 1]) {
    const tag = s === -1 ? "R" : "L";
    const shoulder = grp(chest, `Harpy_Shoulder_${tag}`, [s * 0.215, 0.265, 0.01]);
    const elbow = grp(shoulder, `Harpy_Elbow_${tag}`, [0, -0.23, 0]);
    const hand = grp(elbow, `Harpy_Hand_${tag}`, [0, -0.215, 0]);

    ell(shoulder, `Ombro_${tag}`, [0, 0, 0], [0.064, 0.064, 0.064], skin, 8);
    rod(shoulder, `Braco_${tag}`, [0, -0.01, 0], [0, -0.225, 0], 0.052, 0.044, skin, 8);
    // Feathered forearm bracer
    rod(elbow, `Antebraco_${tag}`, [0, 0, 0], [0, -0.21, 0], 0.044, 0.036, skin, 8);
    ell(elbow, `Bracelete_${tag}`, [0, -0.14, 0], [0.048, 0.055, 0.048], leather, 8);
    plate(
      elbow,
      `Pluma_Antebraco_${tag}`,
      [
        [-0.025, 0.06],
        [0.025, 0.06],
        [0.018, -0.11],
        [0, -0.15],
        [-0.018, -0.11],
      ],
      0.012,
      featherCovert,
      [s * 0.045, -0.1, -0.03],
      [0.1, s * 1.1, 0],
      0.002,
    );
    ell(hand, `Mao_${tag}`, [0, -0.035, 0.015], [0.046, 0.05, 0.044], skinShadow, 8);
    // Razor avian finger talons on left free hand
    if (tag === "L") {
      for (let ti = 0; ti < 3; ti++) {
        const tx = (ti - 1) * 0.028;
        tube(
          hand,
          `Garra_Mao_L_${ti}`,
          [
            [tx, -0.065, 0.035],
            [tx * 1.1, -0.12, 0.072],
            [tx * 1.05, -0.165, 0.06],
          ],
          [0.013, 0.009, 0.002],
          talonMat,
          5,
          5,
        );
      }
    }

    arms[tag] = { shoulder, elbow, hand };
  }

  // Gnarled bone-and-ironwood club in right hand (executable SRD attack: `club`, melee 1d6)
  const club = grp(arms.R.hand, "Clava_Harpia", [0, -0.04, 0.055], [Math.PI / 2, 0, 0]);
  rod(club, "Cabo_Clava", [0, -0.12, 0], [0, 0.24, 0], 0.026, 0.034, leather, 7);
  loft(
    club,
    "Cabeca_Clava",
    [
      { center: [0, 0.22, 0], rx: 0.038, ry: 0.038 },
      { center: [0.01, 0.38, 0.005], rx: 0.076, ry: 0.072 },
      { center: [-0.006, 0.5, -0.004], rx: 0.088, ry: 0.084 },
      { center: [0, 0.58, 0], rx: 0.056, ry: 0.056 },
    ],
    wood,
    9,
  );
  addMesh(
    club,
    "Aro_Clava",
    new T.TorusGeometry(0.078, 0.015, 6, 12),
    bronze,
    [0, 0.44, 0],
    [Math.PI / 2, 0, 0],
  );
  // Bone studs protruding from club head
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    const y = i % 2 === 0 ? 0.49 : 0.39;
    tube(
      club,
      `Espinho_Clava_${i}`,
      [
        [Math.cos(a) * 0.068, y, Math.sin(a) * 0.068],
        [Math.cos(a) * 0.135, y + 0.015, Math.sin(a) * 0.135],
      ],
      [0.022, 0.005],
      bone,
      4,
      5,
    );
  }
  grp(club, "Strike_Tip", [0, 0.54, 0.06]);

  // === DIGITIGRADE BIRD-OF-PREY LEGS & RAZOR TALONS ===
  const legs: Record<"L" | "R", { hip: T.Group; knee: T.Group; ankle: T.Group; foot: T.Group }> = {} as never;
  for (const s of [-1, 1]) {
    const tag = s === -1 ? "R" : "L";
    const hip = grp(core, `Harpy_Hip_${tag}`, [s * 0.105, -0.03, 0]);
    const knee = grp(hip, `Harpy_Knee_${tag}`, [0, -0.24, 0.055]);
    const ankle = grp(knee, `Harpy_Ankle_${tag}`, [0, -0.22, -0.08]);
    const foot = grp(ankle, `Harpy_Foot_${tag}`, [0, -0.17, 0.045]);

    // Feathered upper bird thigh
    loft(
      hip,
      `Coxa_Plumada_${tag}`,
      [
        { center: [0, 0.01, 0], rx: 0.092, ry: 0.096 },
        { center: [0, -0.12, 0.025], rx: 0.088, ry: 0.09 },
        { center: [0, -0.235, 0.05], rx: 0.056, ry: 0.058 },
      ],
      featherCovert,
      9,
    );
    // Scaly raptor shin angling back to bird ankle
    rod(knee, `Canela_Ave_${tag}`, [0, 0, 0], [0, -0.22, -0.08], 0.046, 0.032, legScale, 8);
    ell(ankle, `Tornozelo_Ave_${tag}`, [0, 0, 0], [0.038, 0.038, 0.04], legScale, 7);
    rod(ankle, `Tarsometatarso_${tag}`, [0, 0, 0], [0, -0.17, 0.045], 0.032, 0.03, legScale, 7);

    // Three forward hooked raptor toes + rear hallux talon
    ell(foot, `Base_Garra_${tag}`, [0, -0.01, 0.02], [0.042, 0.026, 0.048], legScale, 7);
    for (const tx of [-0.048, 0, 0.048]) {
      tube(
        foot,
        `Dedo_Ave_${tag}_${tx}`,
        [
          [tx * 0.45, -0.012, 0.04],
          [tx * 1.15, -0.02, 0.13],
          [tx * 1.25, -0.052, 0.168],
        ],
        [0.018, 0.013, 0.003],
        talonMat,
        5,
        5,
      );
    }
    tube(
      foot,
      `Esporao_Tras_${tag}`,
      [
        [0, -0.01, -0.015],
        [0, -0.022, -0.085],
        [0, -0.046, -0.105],
      ],
      [0.016, 0.011, 0.003],
      talonMat,
      4,
      5,
    );

    legs[tag] = { hip, knee, ankle, foot };
  }

  const animated: T.Object3D[] = [
    core,
    chest,
    head,
    jaw,
    tailFan,
    wings.L.inner,
    wings.L.outer,
    wings.R.inner,
    wings.R.outer,
    arms.L.shoulder,
    arms.L.elbow,
    arms.L.hand,
    arms.R.shoulder,
    arms.R.elbow,
    arms.R.hand,
    legs.L.hip,
    legs.L.knee,
    legs.L.ankle,
    legs.L.foot,
    legs.R.hip,
    legs.R.knee,
    legs.R.ankle,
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
    // Visual flight hover envelope during Walk: lifts off cleanly, beats wings twice, settles back at u = 1
    const fly = walk ? smooth01(u * 5.2) * smooth01((1 - u) * 5.2) : 0;
    const flap = walk ? Math.cos(cyc * 2) * fly : 0;
    const flapLag = walk ? Math.cos(cyc * 2 - 0.85) * fly : 0;
    const windup = atk ? env(u, [[0, 0], [0.26, 1], [0.43, 0], [1, 0]]) : 0;
    const strike = atk ? env(u, [[0, 0], [0.28, 0], [0.45, 1], [0.65, 0.45], [1, 0]]) : 0;
    const recoil = hit ? env(u, [[0, 0], [0.28, 1], [0.62, 0.35], [1, 0]]) : 0;
    const kneel = death ? env(u, [[0, 0], [0.24, 1], [0.54, 0], [1, 0]]) : 0;
    const fall = death ? smooth01((u - 0.12) / 0.8) : 0;

    // Core perches cleanly in Idle, lifts into visual swooping flight in Walk, lunges on Attack,
    // collapses face-down forward in Death with both wings splayed flat along the floor plane!
    core.position.y +=
      0.018 * breath +
      fly * 0.44 -
      flap * 0.065 +
      0.08 * windup +
      0.05 * strike -
      0.04 * recoil -
      0.14 * kneel -
      0.58 * fall;
    core.position.z += -0.1 * windup + 0.34 * strike - 0.1 * recoil + 0.14 * fall;
    core.rotation.set(
      0.06 + 0.28 * fly - 0.16 * windup + 0.28 * strike - 0.18 * recoil + 0.16 * kneel + 1.42 * fall,
      -0.36 * windup + 0.46 * strike + 0.14 * recoil + 0.12 * fall,
      (walk ? 0.06 * Math.sin(cyc) : 0) + 0.14 * fall + 0.08 * recoil,
    );

    chest.rotation.set(
      0.06 + 0.03 * breath + 0.1 * fly - 0.18 * windup + 0.26 * strike - 0.2 * recoil - 0.1 * fall,
      -0.36 * windup + 0.48 * strike,
      0,
    );

    head.rotation.set(
      -0.05 - 0.26 * fly - 0.14 * windup + 0.1 * strike - 0.26 * recoil - 0.32 * fall,
      (idle ? 0.16 * Math.sin(cyc) : 0) + 0.24 * windup - 0.2 * strike + 0.18 * recoil + 0.72 * fall,
      (idle ? 0.06 * Math.sin(cyc * 2) : 0) - 0.2 * fall,
    );
    jaw.rotation.x = 0.04 + 0.28 * Math.max(windup, strike * 0.6) + 0.26 * recoil + 0.22 * fall;
    tailFan.rotation.x = 0.12 - 0.35 * fly + 0.14 * strike - 0.22 * fall;

    // Articulated wings: majestic swept-back perched arch in Idle, wide soaring wingbeats in Walk,
    // dramatic flare in Attack, and splayed flat along the ground plane in Death!
    for (const s of [-1, 1]) {
      const tag = s === -1 ? "R" : "L";
      wings[tag].inner.rotation.set(
        -0.12 + 0.18 * fly - 0.2 * windup + 0.16 * strike + 0.16 * recoil + 0.18 * fall,
        s * (0.64 - 0.48 * fly + 0.22 * windup - 0.18 * strike + 0.16 * recoil - 0.44 * fall),
        s * (0.28 + 0.05 * breath + 0.68 * flap + 0.32 * windup - 0.26 * strike + 0.26 * recoil - 0.26 * fall),
      );
      wings[tag].outer.rotation.set(
        0.04,
        s * (0.28 - 0.24 * fly + 0.1 * windup - 0.14 * strike - 0.24 * fall),
        s * (-0.32 + 0.54 * flapLag + 0.22 * windup - 0.14 * strike + 0.2 * fall),
      );
    }

    // Right arm drives the gnarled club overhead into a sharp forward strike; sprawls flat sideways in Death
    arms.R.shoulder.rotation.set(
      -0.36 + 0.05 * breath + 0.2 * fly - 1.72 * windup - 1.08 * strike + 0.38 * recoil + 0.44 * fall,
      -0.12 - 0.34 * windup + 0.44 * strike + 0.12 * fall,
      -0.2 - 0.52 * windup + 0.16 * strike - 0.32 * recoil - 0.96 * fall,
    );
    arms.R.elbow.rotation.set(
      -0.68 - 0.05 * breath - 0.14 * fly - 0.25 * windup + 0.62 * strike - 0.22 * recoil + 0.62 * fall,
      0,
      0,
    );
    arms.R.hand.rotation.set(0.1 - 0.36 * windup + 0.62 * strike + 1.28 * fall, 0.28 * fall, -0.42 * fall);

    // Left taloned arm balances swoop & flares back on strike; drapes flat sideways in Death
    arms.L.shoulder.rotation.set(
      -0.28 - 0.05 * breath + 0.32 * fly + 0.35 * windup - 0.62 * strike + 0.36 * recoil + 0.36 * fall,
      0.18 + 0.2 * windup - 0.28 * strike - 0.12 * fall,
      0.24 + 0.22 * fly + 0.24 * windup + 0.18 * strike + 0.42 * recoil + 0.96 * fall,
    );
    arms.L.elbow.rotation.set(-0.56 - 0.18 * fly - 0.16 * windup + 0.24 * strike + 0.52 * fall, 0, 0);
    arms.L.hand.rotation.set(0.12 + 0.22 * strike, 0, 0);

    // Digitigrade bird legs: perched in Idle, tucked cleanly beneath body during Walk flight, stretched flat back in Death
    for (const [idx, tag] of (["R", "L"] as const).entries()) {
      const s = tag === "R" ? -1 : 1;
      const flyCycle = walk ? Math.sin(cyc * 2 + idx * 0.5) * 0.08 * fly : 0;
      const step = tag === "L" ? 0.24 * strike - 0.1 * windup : -0.18 * strike + 0.12 * windup;
      legs[tag].hip.rotation.set(
        -0.16 - 0.52 * fly + flyCycle - step + 0.14 * recoil + 0.14 * fall,
        s * 0.08,
        s * 0.06 + s * 0.1 * fall,
      );
      legs[tag].knee.rotation.set(
        0.24 + 0.68 * fly + 0.16 * windup + 0.3 * kneel - 0.14 * fall,
        0,
        0,
      );
      legs[tag].ankle.rotation.set(-0.14 - 0.45 * fly - 0.1 * kneel + 0.1 * fall, 0, 0);
      legs[tag].foot.rotation.set(0.06 + 0.52 * fly + 0.42 * fall, 0, -s * 0.05);
    }
  };

  const clips = bakeCharacterClips(root, core, animated, pose, {
    Idle: 2.4,
    Walk: 1.36,
    Attack: 1.06,
    Hit: 0.48,
    Death: 1.34,
  });

  return { root, clips, strikeNodeName: "Strike_Tip" };
}
