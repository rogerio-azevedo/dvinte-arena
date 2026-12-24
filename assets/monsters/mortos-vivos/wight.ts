// Wight (wight) — Medium 1x1 stylized KayKit-inspired low-poly miniature.
// Fallen ancient barrow-warrior with desiccated ash-grey skin, cold frost-cyan eyes,
// notched iron burial circlet, rusted half-breastplate over tattered crimson-slate war rags,
// and bare life-draining unarmed slam (NO sword, clearly distinct from spectre/ghoul/skeleton).
import * as T from "three";
import {
  TAU,
  addMesh,
  bakeCharacterClips,
  box,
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

export function buildWight(): BakedModelResult {
  const skin = mat("Pele acinzentada", 0x899299, { roughness: 0.84 });
  const skinDark = mat("Pele cadavérica sombra", 0x5c646c, { roughness: 0.88 });
  const hairMat = mat("Cabelo cinza-prata", 0xb8bec2, { roughness: 0.9 });
  const armorIron = metalMat("Ferro de túmulo", 0x414852, 0.56, 0.6);
  const armorRust = metalMat("Ferro oxidado", 0x6b4735, 0.66, 0.42);
  const cloakMain = mat("Manto carmesim gasto", 0x4c212b, { roughness: 0.92 });
  const ragDark = mat("Farrapos ardósia", 0x2a2f36, { roughness: 0.94 });
  const leather = mat("Couro ressecado", 0x3a2a22, { roughness: 0.86 });
  const eyeSocket = mat("Órbita profunda", 0x161b21, { roughness: 0.94 });
  const eyeCold = glowMat("Olho frio gélido", 0x8cefff, 0x2ec4e6, 1.2);
  const nailMat = mat("Unhas escuras", 0x2d3238, { roughness: 0.6 });

  const root = new T.Group();
  root.name = "Root";

  const core = grp(root, "Wight_Core", [0, 0.65, 0]);
  const chest = grp(core, "Wight_Chest", [0, 0.14, 0.01]);
  const head = grp(chest, "Wight_Head", [0, 0.37, 0.03]);
  const jaw = grp(head, "Wight_Jaw", [0, -0.066, 0.044]);
  const cloak = grp(chest, "Wight_Cloak", [0, 0.33, -0.14]);

  // === PELVIS, LEATHER WAR-BELT & TATTERED SURCOAT ===
  loft(
    core,
    "Quadril_Wight",
    [
      { center: [0, -0.05, 0], rx: 0.152, ry: 0.124 },
      { center: [0, 0.05, 0], rx: 0.168, ry: 0.136 },
      { center: [0, 0.14, 0], rx: 0.145, ry: 0.116 },
    ],
    ragDark,
    11,
  );
  addMesh(
    core,
    "Cinto_Guerreiro",
    new T.TorusGeometry(0.152, 0.025, 6, 14),
    leather,
    [0, 0.115, 0.005],
    [Math.PI / 2, 0, 0],
    [1.06, 0.88, 1],
  );
  box(core, "Fivela_Ferro", [0, 0.115, 0.146], [0.072, 0.058, 0.024], armorIron);
  // Tattered surcoat tassets & notched ancient hip plates (no sword/weapon attached!)
  plate(
    core,
    "Sobretudo_Frente",
    [
      [-0.088, 0.09],
      [0.088, 0.09],
      [0.096, -0.22],
      [0.035, -0.28],
      [0, -0.19],
      [-0.045, -0.29],
      [-0.092, -0.2],
    ],
    0.018,
    cloakMain,
    [0, 0.01, 0.142],
    [0.14, 0, 0],
    0.004,
  );
  for (const s of [-1, 1]) {
    plate(
      core,
      `Tasset_Ferro_${s > 0 ? "L" : "R"}`,
      [
        [-0.072, 0.08],
        [0.072, 0.08],
        [0.08, -0.14],
        [0, -0.17],
        [-0.08, -0.12],
      ],
      0.018,
      s > 0 ? armorIron : armorRust,
      [s * 0.165, 0.01, 0.01],
      [0, Math.PI / 2, -s * 0.16],
      0.004,
    );
  }

  // === GAUNT WARRIOR CHEST, CRACKED HALF-BREASTPLATE & TATTERED CLOAK ===
  loft(
    chest,
    "Torso_Wight",
    [
      { center: [0, -0.02, 0], rx: 0.142, ry: 0.114 },
      { center: [0, 0.13, 0.015], rx: 0.188, ry: 0.144 },
      { center: [0, 0.27, 0.015], rx: 0.212, ry: 0.15 },
      { center: [0, 0.35, 0.005], rx: 0.135, ry: 0.108 },
    ],
    ragDark,
    12,
  );
  // Pitted ancient barrow breastplate with rusted edge & broken diagonal notch
  plate(
    chest,
    "Peitoral_Tumba",
    [
      [-0.165, 0.31],
      [-0.04, 0.27],
      [0.05, 0.29],
      [0.165, 0.31],
      [0.18, 0.13],
      [0.11, 0.01],
      [-0.12, 0.03],
      [-0.175, 0.15],
    ],
    0.034,
    armorIron,
    [0, 0.01, 0.142],
    [-0.06, 0, 0],
    0.007,
  );
  // Oxidized trim band & collar gorget
  plate(
    chest,
    "Gorgerim_Ferro",
    [
      [-0.13, 0.04],
      [0.13, 0.04],
      [0.15, -0.04],
      [0, -0.075],
      [-0.15, -0.04],
    ],
    0.024,
    armorRust,
    [0, 0.31, 0.128],
    [-0.2, 0, 0],
    0.005,
  );
  rod(chest, "Bandoleira_Wight", [-0.15, 0.32, 0.14], [0.15, 0.03, 0.15], 0.024, 0.024, leather, 6);
  rod(chest, "Pescoco_Wight", [0, 0.32, 0.01], [0, 0.395, 0.025], 0.062, 0.058, skinDark, 8);

  // Tattered ancient warrior cloak hanging behind back
  plate(
    cloak,
    "Manto_Principal",
    [
      [-0.2, 0.02],
      [0.2, 0.02],
      [0.27, -0.52],
      [0.14, -0.68],
      [0.05, -0.54],
      [-0.04, -0.72],
      [-0.16, -0.56],
      [-0.26, -0.64],
    ],
    0.02,
    cloakMain,
    [0, 0, -0.03],
    [0.18, 0, 0],
    0.004,
  );
  for (const s of [-1, 1]) {
    ell(cloak, `Fecho_Manto_${s}`, [s * 0.16, 0.0, 0.04], [0.034, 0.034, 0.022], armorRust, 7);
  }

  // === GAUNT ASHEN-GREY WARRIOR HEAD, BROKEN IRON CIRCLET & COLD EYES ===
  ell(head, "Cranio_Wight", [0, 0.075, 0], [0.132, 0.145, 0.138], skin, 11);
  // Gaunt sunken cheek ridges & sharp brow
  ell(head, "Sobran_Wight", [0, 0.106, 0.112], [0.112, 0.026, 0.042], skinDark, 8, [0.16, 0, 0]);
  ell(head, "Nariz_Wight", [0, 0.048, 0.134], [0.02, 0.032, 0.024], skinDark, 7);
  for (const s of [-1, 1]) {
    ell(head, `Orbita_Wight_${s}`, [s * 0.052, 0.076, 0.118], [0.036, 0.026, 0.02], eyeSocket, 8);
    ell(head, `Olho_Wight_${s}`, [s * 0.052, 0.076, 0.133], [0.022, 0.015, 0.012], eyeCold, 8);
  }
  ell(jaw, "Queixo_Wight", [0, -0.012, 0.04], [0.074, 0.046, 0.072], skin, 8);
  box(jaw, "Boca_Wight", [0, 0.018, 0.088], [0.062, 0.018, 0.022], eyeSocket);

  // Ancient jagged barrow-warrior iron circlet/crown
  addMesh(
    head,
    "Coroa_Ferro",
    new T.TorusGeometry(0.136, 0.018, 6, 14),
    armorIron,
    [0, 0.14, 0],
    [Math.PI / 2 + 0.06, 0, 0],
  );
  for (let i = 0; i < 5; i++) {
    const a = -1.1 + i * 0.55;
    const h = i === 2 ? 0.095 : i === 1 || i === 3 ? 0.062 : 0.048;
    if (i === 1) continue; // intentionally broken prong!
    tube(
      head,
      `Ponta_Coroa_${i}`,
      [
        [Math.sin(a) * 0.134, 0.145, Math.cos(a) * 0.134],
        [Math.sin(a) * 0.145, 0.145 + h, Math.cos(a) * 0.145],
      ],
      [0.02, 0.005],
      i === 2 ? armorRust : armorIron,
      4,
      5,
    );
  }
  // Ragged matted silver-ash warrior hair locks streaming backward
  for (let i = 0; i < 6; i++) {
    const spread = (i - 2.5) * 0.055;
    tube(
      head,
      `Cabelo_Wight_${i}`,
      [
        [spread, 0.14, -0.05],
        [spread * 1.3, 0.05, -0.15],
        [spread * 1.5, -0.1, -0.18],
      ],
      [0.036, 0.028, 0.008],
      hairMat,
      5,
      5,
      0.55,
    );
  }

  // === GAUNT UNARMED WARRIOR ARMS (NO SWORD!) WITH RUSTED PAULDRON & LIFE-DRAINING HANDS ===
  const arms: Record<"L" | "R", { shoulder: T.Group; elbow: T.Group; hand: T.Group }> = {} as never;
  for (const s of [-1, 1]) {
    const tag = s === -1 ? "R" : "L";
    const shoulder = grp(chest, `Wight_Shoulder_${tag}`, [s * 0.235, 0.275, 0.01]);
    const elbow = grp(shoulder, `Wight_Elbow_${tag}`, [0, -0.245, 0]);
    const hand = grp(elbow, `Wight_Hand_${tag}`, [0, -0.235, 0]);

    // Asymmetric weathered iron pauldron (heavier intact pauldron on left, ragged leather on right)
    if (tag === "L") {
      ell(shoulder, "Ombreira_Ferro_L", [0.025, 0.025, 0], [0.115, 0.088, 0.112], armorIron, 9, [0, 0, -0.26]);
      ell(shoulder, "Borda_Ombreira_L", [0.035, -0.025, 0], [0.11, 0.036, 0.105], armorRust, 8, [0, 0, -0.26]);
    } else {
      ell(shoulder, "Ombreira_Rota_R", [-0.02, 0.02, 0], [0.092, 0.068, 0.09], armorRust, 8, [0, 0, 0.2]);
    }

    rod(shoulder, `Braco_Wight_${tag}`, [0, -0.01, 0], [0, -0.24, 0], 0.062, 0.052, ragDark, 8);
    ell(elbow, `Cotovelo_Wight_${tag}`, [0, 0, 0], [0.056, 0.054, 0.056], armorIron, 8);
    rod(elbow, `Antebraco_Wight_${tag}`, [0, 0, 0], [0, -0.23, 0], 0.052, 0.044, skin, 8);
    rod(elbow, `Bracadeira_Wight_${tag}`, [0, -0.09, 0], [0, -0.21, 0], 0.056, 0.05, armorIron, 8);

    // Bare grasping ash-grey corpse hand (unarmed `slam` attack!)
    ell(hand, `Mao_Wight_${tag}`, [0, -0.045, 0.02], [0.056, 0.064, 0.052], skin, 8);
    for (let fi = 0; fi < 3; fi++) {
      const fx = (fi - 1) * 0.03;
      tube(
        hand,
        `Dedo_Wight_${tag}_${fi}`,
        [
          [fx, -0.075, 0.045],
          [fx * 1.15, -0.125, 0.092],
          [fx * 1.1, -0.165, 0.088],
        ],
        [0.015, 0.011, 0.004],
        fi === 1 ? nailMat : skinDark,
        5,
        5,
      );
    }

    arms[tag] = { shoulder, elbow, hand };
  }

  grp(arms.R.hand, "Strike_Tip", [0, -0.12, 0.11]);

  // === ARMORED WARRIOR LEGS & IRON BOOTS ===
  const legs: Record<"L" | "R", { hip: T.Group; knee: T.Group; foot: T.Group }> = {} as never;
  for (const s of [-1, 1]) {
    const tag = s === -1 ? "R" : "L";
    const hip = grp(core, `Wight_Hip_${tag}`, [s * 0.105, -0.03, 0]);
    const knee = grp(hip, `Wight_Knee_${tag}`, [0, -0.295, 0.02]);
    const foot = grp(knee, `Wight_Foot_${tag}`, [0, -0.29, -0.01]);

    loft(
      hip,
      `Coxa_Wight_${tag}`,
      [
        { center: [0, 0, 0], rx: 0.088, ry: 0.09 },
        { center: [0, -0.15, 0.01], rx: 0.08, ry: 0.082 },
        { center: [0, -0.29, 0.02], rx: 0.066, ry: 0.068 },
      ],
      ragDark,
      9,
    );
    ell(knee, `Joelho_Ferro_${tag}`, [0, 0, 0.02], [0.068, 0.066, 0.072], armorIron, 8);
    loft(
      knee,
      `Greva_Wight_${tag}`,
      [
        { center: [0, -0.01, 0], rx: 0.066, ry: 0.068 },
        { center: [0, -0.15, -0.005], rx: 0.062, ry: 0.064 },
        { center: [0, -0.285, -0.01], rx: 0.056, ry: 0.06 },
      ],
      leather,
      9,
    );
    ell(foot, `Bota_Wight_${tag}`, [0, -0.024, 0.052], [0.072, 0.042, 0.12], armorIron, 9);
    legs[tag] = { hip, knee, foot };
  }

  const animated: T.Object3D[] = [
    core,
    chest,
    head,
    jaw,
    cloak,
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
    const windup = atk ? env(u, [[0, 0], [0.27, 1], [0.43, 0], [1, 0]]) : 0;
    const thrust = atk ? env(u, [[0, 0], [0.28, 0], [0.44, 1], [0.64, 0.45], [1, 0]]) : 0;
    const recoil = hit ? env(u, [[0, 0], [0.28, 1], [0.62, 0.34], [1, 0]]) : 0;
    const kneel = death ? env(u, [[0, 0], [0.24, 1], [0.54, 0], [1, 0]]) : 0;
    const fall = death ? smooth01((u - 0.12) / 0.8) : 0;

    // Alert predatory barrow-warrior stance; collapses flat forward onto ground in Death
    core.position.y +=
      (walk ? 0.038 * Math.abs(Math.sin(cyc)) : 0.015 * breath) -
      0.045 * windup -
      0.035 * thrust -
      0.04 * recoil -
      0.16 * kneel -
      0.56 * fall;
    core.position.z += -0.1 * windup + 0.32 * thrust - 0.1 * recoil + 0.15 * fall;
    core.rotation.set(
      0.08 - 0.14 * windup + 0.24 * thrust - 0.18 * recoil + 0.16 * kneel + 1.42 * fall,
      -0.44 * windup + 0.52 * thrust + (walk ? 0.1 * Math.sin(cyc) : 0) + 0.14 * recoil + 0.12 * fall,
      (walk ? 0.045 * Math.sin(cyc) : 0) + 0.14 * fall + 0.08 * recoil,
    );

    chest.rotation.set(
      0.08 + 0.028 * breath - 0.2 * windup + 0.24 * thrust - 0.2 * recoil - 0.1 * fall,
      -0.42 * windup + 0.5 * thrust + (walk ? -0.09 * Math.sin(cyc) : 0),
      -0.06 * windup + 0.06 * thrust,
    );

    head.rotation.set(
      -0.06 - 0.03 * breath - 0.12 * windup + 0.1 * thrust - 0.24 * recoil - 0.26 * fall,
      (idle ? 0.14 * Math.sin(cyc) : 0) + 0.28 * windup - 0.26 * thrust + 0.18 * recoil + 0.62 * fall,
      -0.16 * fall,
    );
    jaw.rotation.x = 0.04 + 0.28 * Math.max(windup * 0.6, thrust) + 0.22 * recoil + 0.2 * fall;
    cloak.rotation.set(
      0.08 + (walk ? 0.22 + 0.12 * Math.sin(cyc * 2) : 0.05 * breath) - 0.12 * windup + 0.36 * thrust - 0.22 * fall,
      0,
      walk ? 0.08 * Math.sin(cyc) : 0,
    );

    // Unarmed grasping palm/fist slam (NO weapon!)
    const rWalk = walk ? Math.sin(cyc) : 0;
    arms.R.shoulder.rotation.set(
      -0.38 + 0.05 * breath + 0.42 * rWalk - 1.38 * windup - 1.32 * thrust + 0.36 * recoil + 0.42 * fall,
      -0.14 - 0.44 * windup + 0.46 * thrust + 0.12 * fall,
      -0.18 - 0.48 * windup + 0.18 * thrust - 0.28 * recoil - 0.88 * fall,
    );
    arms.R.elbow.rotation.set(
      -0.72 - 0.05 * breath - 0.18 * Math.max(0, rWalk) - 0.42 * windup + 0.64 * thrust - 0.18 * recoil + 0.52 * fall,
      0,
      0,
    );
    arms.R.hand.rotation.set(0.18 - 0.32 * windup + 0.48 * thrust, 0, 0);

    const lWalk = walk ? -Math.sin(cyc) : 0;
    arms.L.shoulder.rotation.set(
      -0.46 - 0.05 * breath + 0.42 * lWalk + 0.34 * windup - 0.42 * thrust + 0.32 * recoil + 0.4 * fall,
      0.16 + 0.22 * windup - 0.22 * thrust - 0.12 * fall,
      0.2 + 0.18 * windup + 0.16 * thrust + 0.32 * recoil + 0.9 * fall,
    );
    arms.L.elbow.rotation.set(-0.78 - 0.16 * Math.max(0, lWalk) - 0.16 * windup + 0.24 * thrust + 0.52 * fall, 0, 0);
    arms.L.hand.rotation.set(0.14 + 0.18 * thrust, 0, 0);

    // Brisk martial warrior stride (30 ft. speed)
    for (const [idx, tag] of (["R", "L"] as const).entries()) {
      const s = tag === "R" ? -1 : 1;
      const g = walk ? Math.sin(cyc + idx * Math.PI) : 0;
      const lift = walk ? Math.max(0, Math.cos(cyc + idx * Math.PI)) : 0;
      const step = tag === "L" ? 0.3 * thrust - 0.12 * windup : -0.22 * thrust + 0.14 * windup;
      legs[tag].hip.rotation.set(
        -0.1 - 0.48 * g - step + 0.14 * recoil + 0.14 * fall,
        s * 0.08,
        s * 0.06 + s * 0.1 * fall,
      );
      legs[tag].knee.rotation.set(
        0.18 + 0.54 * lift + (tag === "L" ? 0.18 * thrust : 0.1 * windup) + 0.3 * kneel - 0.12 * fall,
        0,
        0,
      );
      legs[tag].foot.rotation.set(-0.08 + 0.16 * g - 0.18 * lift + 0.42 * fall, 0, -s * 0.04);
    }
  };

  const clips = bakeCharacterClips(root, core, animated, pose, {
    Idle: 2.4,
    Walk: 1.02,
    Attack: 1.06,
    Hit: 0.48,
    Death: 1.36,
  });

  return { root, clips, strikeNodeName: "Strike_Tip" };
}
