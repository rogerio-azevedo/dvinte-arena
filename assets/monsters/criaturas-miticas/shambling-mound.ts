// Monte ambulante (shambling-mound) — Large 2x2 stylized KayKit-inspired low-poly miniature.
// Hulking bog mound of braided roots, wet peat, lush moss canopies, broad foliage clusters,
// hanging creepers, pale marsh mushrooms, sunken glowing bog eyes, and massive vegetable club-arms.
import * as T from "three";
import {
  TAU,
  bakeCharacterClips,
  ell,
  env,
  glowMat,
  grp,
  loft,
  mat,
  plate,
  smooth01,
  tube,
  type BakedModelResult,
} from "./lib";

export function buildShamblingMound(): BakedModelResult {
  const rootBark = mat("Raiz encharcada", 0x453120, { roughness: 0.94 });
  const barkLight = mat("Casca marrom-oliva", 0x5f462d, { roughness: 0.92 });
  const peatDark = mat("Turfa escura", 0x261d16, { roughness: 0.96 });
  const mossDeep = mat("Musgo profundo", 0x2b4b21, { roughness: 0.92 });
  const mossMid = mat("Musgo vivo", 0x48762e, { roughness: 0.88 });
  const leafBright = mat("Folhagem broto", 0x73a13e, { roughness: 0.84 });
  const vineMat = mat("Cipó do pântano", 0x3b5825, { roughness: 0.9 });
  const mushroomCap = mat("Cogumelo ocre", 0xc8ab70, { roughness: 0.8 });
  const mushroomRim = mat("Lâmina cogumelo", 0x917548, { roughness: 0.84 });
  const mawDark = mat("Fenda escura", 0x14100c, { roughness: 0.96 });
  const eyeGlow = glowMat("Olho do pântano", 0xbbf249, 0x7ec918, 1.15);

  const root = new T.Group();
  root.name = "Root";

  const core = grp(root, "Mound_Core", [0, 0.68, 0]);
  const torso = grp(core, "Mound_Torso", [0, 0.24, 0.04]);
  const head = grp(torso, "Mound_Head", [0, 0.56, 0.16]);
  const jaw = grp(head, "Mound_Jaw", [0, -0.13, 0.14]);

  // === LOWER PEAT MOUND & BRAIDED ROOT SKIRT ===
  loft(
    core,
    "Base_Turfa",
    [
      { center: [0, -0.06, 0], rx: 0.44, ry: 0.39 },
      { center: [0.02, 0.12, 0.01], rx: 0.49, ry: 0.44 },
      { center: [-0.01, 0.28, 0.02], rx: 0.45, ry: 0.41 },
    ],
    peatDark,
    12,
  );
  // Thick braided exterior roots climbing around the core
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    const x = Math.cos(a);
    const z = Math.sin(a);
    tube(
      core,
      `Raiz_Tronco_${i}`,
      [
        [x * 0.46, -0.14, z * 0.42],
        [x * 0.52 + z * 0.08, 0.08, z * 0.46 - x * 0.08],
        [x * 0.43 - z * 0.06, 0.29, z * 0.39 + x * 0.06],
      ],
      [0.085, 0.072, 0.048],
      i % 2 === 0 ? rootBark : barkLight,
      6,
      5,
    );
  }
  // Hanging swamp-moss apron tendrils around lower rim
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + 0.3;
    plate(
      core,
      `Folha_Cintura_${i}`,
      [
        [-0.08, 0.08],
        [0.08, 0.08],
        [0.11, -0.16],
        [0, -0.26],
        [-0.1, -0.14],
      ],
      0.024,
      i % 2 === 0 ? mossDeep : mossMid,
      [Math.cos(a) * 0.47, 0.06, Math.sin(a) * 0.43],
      [Math.sin(a) * 0.24, Math.atan2(Math.cos(a), Math.sin(a)), -Math.cos(a) * 0.2],
      0.005,
    );
  }

  // === HUNCHED ASYMMETRICAL MOSSY CANOPY TORSO ===
  loft(
    torso,
    "Tronco_Vegetal",
    [
      { center: [0, -0.02, 0], rx: 0.45, ry: 0.4 },
      { center: [0.03, 0.2, 0.03], rx: 0.56, ry: 0.48, ridge: 0.09 },
      { center: [-0.02, 0.45, 0.02], rx: 0.54, ry: 0.46, ridge: 0.12 },
      { center: [0, 0.68, -0.04], rx: 0.38, ry: 0.34 },
      { center: [0, 0.82, -0.07], rx: 0.2, ry: 0.18 },
    ],
    mossDeep,
    12,
  );
  // Asymmetrical mossy humps & layered foliage pads across back and shoulders
  ell(torso, "Corcova_Musgo_L", [0.24, 0.58, -0.08], [0.34, 0.26, 0.3], mossMid, 10);
  ell(torso, "Corcova_Musgo_R", [-0.26, 0.52, -0.05], [0.32, 0.24, 0.29], mossDeep, 10);
  ell(torso, "Copa_Superior", [0.02, 0.78, -0.06], [0.32, 0.2, 0.28], mossMid, 10);
  ell(torso, "Peito_Raizes", [0, 0.26, 0.36], [0.32, 0.24, 0.16], rootBark, 9);

  // Braided vines & chest roots across torso
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    tube(
      torso,
      `Cipo_Torso_${i}`,
      [
        [Math.cos(a) * 0.46, 0.05, Math.sin(a) * 0.4],
        [Math.cos(a + 0.35) * 0.58, 0.34, Math.sin(a + 0.35) * 0.49],
        [Math.cos(a + 0.65) * 0.42, 0.66, Math.sin(a + 0.65) * 0.36],
      ],
      [0.065, 0.052, 0.03],
      i % 2 === 0 ? rootBark : vineMat,
      6,
      5,
    );
  }

  // Broad overlapping fern/foliage clusters bursting from canopy & shoulders
  const leafSpots: Array<{ pos: [number, number, number]; rot: [number, number, number]; scale: number; bright: boolean }> = [
    { pos: [0, 0.88, -0.02], rot: [-0.4, 0, 0], scale: 1.15, bright: true },
    { pos: [0.28, 0.72, 0.06], rot: [-0.25, 0.7, -0.55], scale: 1.05, bright: true },
    { pos: [-0.3, 0.68, 0.04], rot: [-0.25, -0.7, 0.55], scale: 1.05, bright: false },
    { pos: [0.36, 0.5, -0.22], rot: [0.35, 0.9, -0.4], scale: 1.1, bright: false },
    { pos: [-0.34, 0.54, -0.24], rot: [0.38, -0.9, 0.4], scale: 1.1, bright: true },
    { pos: [0, 0.64, -0.42], rot: [0.65, 0, 0], scale: 1.2, bright: true },
    { pos: [0.18, 0.44, 0.42], rot: [-0.55, 0.4, -0.2], scale: 0.9, bright: true },
    { pos: [-0.2, 0.42, 0.4], rot: [-0.55, -0.4, 0.2], scale: 0.9, bright: false },
  ];
  leafSpots.forEach((ls, idx) => {
    const s = ls.scale;
    plate(
      torso,
      `Folhagem_Copa_${idx}`,
      [
        [-0.08 * s, 0.0],
        [-0.14 * s, 0.14 * s],
        [0, 0.29 * s],
        [0.14 * s, 0.14 * s],
        [0.08 * s, 0.0],
      ],
      0.026,
      ls.bright ? leafBright : mossMid,
      ls.pos,
      ls.rot,
      0.006,
    );
  });

  // Pale amber shelf-mushrooms clustered on left shoulder & back for organic contrast!
  const mushSpecs: Array<{ pos: [number, number, number]; r: number; rotZ: number }> = [
    { pos: [0.43, 0.52, 0.14], r: 0.11, rotZ: -0.22 },
    { pos: [0.47, 0.42, 0.06], r: 0.08, rotZ: -0.15 },
    { pos: [-0.41, 0.34, -0.18], r: 0.1, rotZ: 0.24 },
    { pos: [-0.35, 0.25, -0.28], r: 0.075, rotZ: 0.16 },
  ];
  mushSpecs.forEach((ms, idx) => {
    ell(torso, `Cogumelo_Topo_${idx}`, ms.pos, [ms.r, ms.r * 0.38, ms.r * 0.92], mushroomCap, 8, [0, 0, ms.rotZ]);
    ell(
      torso,
      `Cogumelo_Base_${idx}`,
      [ms.pos[0], ms.pos[1] - ms.r * 0.2, ms.pos[2]],
      [ms.r * 0.85, ms.r * 0.2, ms.r * 0.78],
      mushroomRim,
      7,
      [0, 0, ms.rotZ],
    );
  });

  // === HOODED BOG-FACE CAVITY, EERIE MARSH EYES & THORN-ROOT MAW ===
  // Overhanging mossy brow-cap blending smoothly into shoulders
  ell(head, "Capuz_Musgo", [0, 0.12, 0.04], [0.27, 0.17, 0.25], mossMid, 10);
  ell(head, "Sobrancelha_Musgo", [0, 0.08, 0.2], [0.23, 0.075, 0.12], leafBright, 9, [0.2, 0, 0]);
  // Sunken shadowy bog face hollow
  ell(head, "Cavidade_Rosto", [0, -0.02, 0.17], [0.19, 0.14, 0.1], mawDark, 9);
  for (const s of [-1, 1]) {
    ell(head, `Olho_Pantano_${s}`, [s * 0.095, 0.02, 0.252], [0.036, 0.026, 0.02], eyeGlow, 8);
    // Hanging mossy tendrils framing the bog face
    tube(
      head,
      `Gavinha_Rosto_${s}`,
      [
        [s * 0.21, 0.08, 0.14],
        [s * 0.26, -0.06, 0.18],
        [s * 0.23, -0.22, 0.14],
      ],
      [0.036, 0.024, 0.008],
      vineMat,
      5,
      5,
    );
  }
  // Articulated lower root-maw ringed with jagged bark thorns
  ell(jaw, "Mandibula_Raiz", [0, -0.02, 0.06], [0.17, 0.07, 0.11], rootBark, 9);
  for (const tx of [-0.1, -0.035, 0.035, 0.1]) {
    tube(
      jaw,
      `Espinho_Boca_${tx}`,
      [
        [tx, 0.02, 0.13],
        [tx * 0.95, 0.085, 0.145],
      ],
      [0.018, 0.004],
      barkLight,
      4,
      5,
    );
  }

  // === MASSIVE VEGETABLE ROOT-AND-VINE CLUB ARMS ===
  const arms: Record<"L" | "R", { shoulder: T.Group; elbow: T.Group; hand: T.Group }> = {} as never;
  for (const s of [-1, 1]) {
    const tag = s === -1 ? "R" : "L";
    const asym = tag === "R" ? 1.08 : 0.96; // heavier dominant right slam arm
    const shoulder = grp(torso, `Mound_Shoulder_${tag}`, [s * 0.56, 0.42, 0.04]);
    const elbow = grp(shoulder, `Mound_Elbow_${tag}`, [s * 0.08, -0.42, 0.02]);
    const hand = grp(elbow, `Mound_Hand_${tag}`, [0, -0.44, 0.08]);

    // Mossy shoulder burl + overhanging foliage cap
    ell(shoulder, `Ombro_Musgo_${tag}`, [s * 0.04, 0.05, 0], [0.24 * asym, 0.21 * asym, 0.23 * asym], mossMid, 10);
    plate(
      shoulder,
      `Folha_Ombro_${tag}`,
      [
        [-0.12, 0.08],
        [0.12, 0.08],
        [0.14, -0.14],
        [0, -0.22],
        [-0.14, -0.14],
      ],
      0.028,
      leafBright,
      [s * 0.18, 0.06, 0.06],
      [0.12, s * 1.15, -s * 0.25],
      0.006,
    );

    // Gnarled tangled-root upper arm
    loft(
      shoulder,
      `Braco_Raiz_${tag}`,
      [
        { center: [0, -0.02, 0], rx: 0.18 * asym, ry: 0.18 * asym },
        { center: [s * 0.04, -0.21, 0.01], rx: 0.19 * asym, ry: 0.185 * asym },
        { center: [s * 0.07, -0.41, 0.02], rx: 0.17 * asym, ry: 0.165 * asym },
      ],
      rootBark,
      9,
    );
    ell(elbow, `Cotovelo_Raiz_${tag}`, [0, 0, 0], [0.165 * asym, 0.155 * asym, 0.17 * asym], barkLight, 9);

    // Massive club-like vine-wrapped vegetable forearm
    loft(
      elbow,
      `Antebraco_Clava_${tag}`,
      [
        { center: [0, -0.02, 0], rx: 0.17 * asym, ry: 0.17 * asym },
        { center: [0, -0.22, 0.04], rx: 0.22 * asym, ry: 0.21 * asym },
        { center: [0, -0.43, 0.075], rx: 0.24 * asym, ry: 0.22 * asym },
      ],
      mossDeep,
      10,
    );
    // Spiraling thick creeper vines wrapping the slam forearm
    for (let vi = 0; vi < 2; vi++) {
      const side = vi === 0 ? 1 : -1;
      tube(
        elbow,
        `Cipo_Braco_${tag}_${vi}`,
        [
          [side * 0.14, -0.04, 0.08],
          [0, -0.2, 0.22 * asym],
          [-side * 0.18 * asym, -0.36, 0.14],
          [-side * 0.12 * asym, -0.46, 0.04],
        ],
        [0.046, 0.042, 0.036, 0.02],
        vi === 0 ? rootBark : vineMat,
        6,
        5,
      );
    }

    // Massive knotted burl & tendril fist
    ell(hand, `Punho_Vegetal_${tag}`, [0, -0.07, 0.04], [0.23 * asym, 0.18 * asym, 0.21 * asym], rootBark, 10);
    ell(hand, `Musgo_Punho_${tag}`, [0, -0.02, 0.1], [0.19 * asym, 0.12 * asym, 0.15 * asym], mossMid, 8);
    // Whip-like trailing root-tendrils from fist
    for (let ti = 0; ti < 4; ti++) {
      const tx = (ti - 1.5) * 0.095 * asym;
      tube(
        hand,
        `Gavinha_Mao_${tag}_${ti}`,
        [
          [tx, -0.1, 0.12],
          [tx * 1.15, -0.22, 0.19],
          [tx * 1.1, -0.32, 0.15],
        ],
        [0.04, 0.026, 0.008],
        ti % 2 === 0 ? barkLight : vineMat,
        5,
        5,
      );
    }

    arms[tag] = { shoulder, elbow, hand };
  }

  // Slam contact marker right on the leading face of the massive right vegetable fist
  grp(arms.R.hand, "Strike_Tip", [0, -0.18, 0.28]);

  // === HEAVY COLUMNAR ROOT-LEGS & SPLAYED BOG FEET ===
  const legs: Record<"L" | "R", { hip: T.Group; knee: T.Group; foot: T.Group }> = {} as never;
  for (const s of [-1, 1]) {
    const tag = s === -1 ? "R" : "L";
    const hip = grp(core, `Mound_Hip_${tag}`, [s * 0.27, -0.05, 0]);
    const knee = grp(hip, `Mound_Knee_${tag}`, [s * 0.03, -0.32, 0.03]);
    const foot = grp(knee, `Mound_Foot_${tag}`, [0, -0.29, -0.01]);

    loft(
      hip,
      `Perna_Raiz_${tag}`,
      [
        { center: [0, 0.03, 0], rx: 0.22, ry: 0.22 },
        { center: [s * 0.02, -0.16, 0.02], rx: 0.21, ry: 0.2 },
        { center: [s * 0.03, -0.31, 0.03], rx: 0.19, ry: 0.185 },
      ],
      rootBark,
      9,
    );
    ell(knee, `Joelho_Musgo_${tag}`, [0, 0, 0.03], [0.19, 0.16, 0.18], mossDeep, 8);
    loft(
      knee,
      `Canela_Raiz_${tag}`,
      [
        { center: [0, -0.01, 0], rx: 0.185, ry: 0.185 },
        { center: [0, -0.15, 0], rx: 0.195, ry: 0.19 },
        { center: [0, -0.28, -0.01], rx: 0.21, ry: 0.205 },
      ],
      peatDark,
      9,
    );
    // Wide splayed root-tendril foot
    ell(foot, `Pe_Mound_${tag}`, [0, -0.02, 0.05], [0.22, 0.075, 0.24], rootBark, 9);
    for (let ri = 0; ri < 4; ri++) {
      const a = -0.85 + ri * 0.57;
      tube(
        foot,
        `Raiz_Pe_${tag}_${ri}`,
        [
          [Math.sin(a) * 0.13, -0.02, Math.cos(a) * 0.14 + 0.04],
          [Math.sin(a) * 0.24, -0.048, Math.cos(a) * 0.26 + 0.06],
          [Math.sin(a) * 0.3, -0.07, Math.cos(a) * 0.31 + 0.06],
        ],
        [0.046, 0.032, 0.01],
        ri % 2 === 0 ? barkLight : mossDeep,
        4,
        5,
      );
    }

    legs[tag] = { hip, knee, foot };
  }

  const animated: T.Object3D[] = [
    core,
    torso,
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
    const slam = atk ? env(u, [[0, 0], [0.3, 0], [0.48, 1], [0.68, 0.52], [1, 0]]) : 0;
    const recoil = hit ? env(u, [[0, 0], [0.3, 1], [0.64, 0.36], [1, 0]]) : 0;
    const slump = death ? env(u, [[0, 0], [0.28, 1], [0.58, 0], [1, 0]]) : 0;
    const fall = death ? smooth01((u - 0.14) / 0.8) : 0;

    // Ponderous shambling core: heavy side-to-side lurch in Walk, crushing lunge in Attack,
    // collapses forward into a sprawled bog mound in Death!
    core.position.y +=
      (walk ? 0.04 * Math.abs(Math.sin(cyc)) : 0.02 * breath) +
      0.04 * windup -
      0.07 * slam -
      0.035 * recoil -
      0.16 * slump -
      0.62 * fall;
    core.position.z += -0.14 * windup + 0.36 * slam - 0.1 * recoil + 0.2 * fall;
    core.rotation.set(
      0.08 - 0.16 * windup + 0.28 * slam - 0.16 * recoil + 0.18 * slump + 1.36 * fall,
      -0.46 * windup + 0.44 * slam + (walk ? 0.13 * Math.sin(cyc) : 0) + 0.12 * recoil + 0.12 * fall,
      (walk ? 0.1 * Math.sin(cyc) : 0) + 0.18 * fall + 0.08 * recoil,
    );

    torso.rotation.set(
      0.12 + 0.035 * breath - 0.24 * windup + 0.34 * slam - 0.18 * recoil - 0.12 * fall,
      -0.42 * windup + 0.46 * slam + (walk ? -0.1 * Math.sin(cyc) : 0),
      -0.08 * windup + 0.08 * slam,
    );

    head.rotation.set(
      -0.08 - 0.03 * breath - 0.16 * windup + 0.16 * slam - 0.22 * recoil - 0.2 * fall,
      (idle ? 0.1 * Math.sin(cyc) : 0) + 0.22 * windup - 0.18 * slam + 0.14 * recoil + 0.35 * fall,
      0,
    );
    jaw.rotation.x = 0.06 + 0.42 * Math.max(windup * 0.8, slam) + 0.25 * recoil + 0.3 * fall;

    // Massive right club-arm: hoists high behind shoulder in windup, drives crushing slam forward; sprawls flat in Death
    const rWalk = walk ? Math.sin(cyc) : 0;
    arms.R.shoulder.rotation.set(
      -0.3 + 0.05 * breath + 0.34 * rWalk - 1.72 * windup - 1.24 * slam + 0.38 * recoil + 0.38 * fall,
      -0.12 - 0.44 * windup + 0.42 * slam + 0.12 * fall,
      -0.18 - 0.56 * windup + 0.2 * slam - 0.28 * recoil - 0.94 * fall,
    );
    arms.R.elbow.rotation.set(
      -0.52 - 0.05 * breath - 0.16 * Math.max(0, rWalk) - 0.36 * windup + 0.44 * slam - 0.18 * recoil + 0.48 * fall,
      0,
      0,
    );
    arms.R.hand.rotation.set(0.14 - 0.28 * windup + 0.36 * slam - 0.1 * fall, 0, 0);

    // Massive left root-arm swings low as heavy counter-weight; sprawls outward flat in Death
    const lWalk = walk ? -Math.sin(cyc) : 0;
    arms.L.shoulder.rotation.set(
      -0.36 - 0.05 * breath + 0.34 * lWalk + 0.36 * windup - 0.58 * slam + 0.34 * recoil + 0.42 * fall,
      0.16 + 0.22 * windup - 0.26 * slam - 0.12 * fall,
      0.22 + 0.24 * windup + 0.18 * slam + 0.34 * recoil + 0.96 * fall,
    );
    arms.L.elbow.rotation.set(-0.56 - 0.14 * Math.max(0, lWalk) - 0.18 * windup + 0.2 * slam + 0.52 * fall, 0, 0);
    arms.L.hand.rotation.set(0.12 + 0.18 * slam, 0, 0);

    // Heavy columnar root-legs shuffling deliberately; relax back along ground in Death
    for (const [idx, tag] of (["R", "L"] as const).entries()) {
      const s = tag === "R" ? -1 : 1;
      const g = walk ? Math.sin(cyc + idx * Math.PI) : 0;
      const lift = walk ? Math.max(0, Math.cos(cyc + idx * Math.PI)) : 0;
      const step = tag === "L" ? 0.28 * slam - 0.12 * windup : -0.22 * slam + 0.14 * windup;
      legs[tag].hip.rotation.set(
        -0.14 - 0.38 * g - step + 0.14 * recoil + 0.14 * fall,
        s * 0.08,
        s * 0.06 + s * 0.12 * fall,
      );
      legs[tag].knee.rotation.set(
        0.24 + 0.42 * lift + (tag === "L" ? 0.18 * slam : 0.1 * windup) + 0.3 * slump - 0.16 * fall,
        0,
        0,
      );
      legs[tag].foot.rotation.set(-0.08 + 0.14 * g - 0.16 * lift + 0.44 * fall, 0, -s * 0.05);
    }
  };

  const clips = bakeCharacterClips(root, core, animated, pose, {
    Idle: 2.6,
    Walk: 1.24,
    Attack: 1.24,
    Hit: 0.54,
    Death: 1.46,
  });

  return { root, clips, strikeNodeName: "Strike_Tip" };
}
