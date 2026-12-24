// Diabo das Correntes (chain-devil) — Medium 1x1 stylized KayKit-inspired low-poly miniature.
// Gaunt menacing infernal humanoid swathed in tattered dark-crimson burial wraps and forged iron
// shackles/chains, wielding a 4-segment articulated barbed whip-chain in its right hand and a
// secondary coiled chain on its left. Pure melee whip-lash impact matching SRD `chain` (2d4),
// without inventing grapple, dancing chains, or unnerving gaze effects.
import * as T from "three";
import {
  TAU,
  addMesh,
  bakeCharacterClips,
  box,
  chainLink,
  cone,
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

export function buildChainDevil(): BakedModelResult {
  const skinAsh = mat("Pele cinza-carmim", 0x8d6360, { roughness: 0.84 });
  const robeDark = mat("Manto bordô escuro", 0x45181e, { roughness: 0.9 });
  const robeMid = mat("Faixa carmesim seca", 0x6b262d, { roughness: 0.88 });
  const leatherDark = mat("Couro enegrecido", 0x241c1d, { roughness: 0.86 });
  const ironDark = metalMat("Ferro forjado escuro", 0x383d45, 0.46, 0.72);
  const ironChain = metalMat("Elo de ferro aço", 0x6c7582, 0.38, 0.78);
  const ironEdge = metalMat("Farpas aço claro", 0x9fa9b5, 0.3, 0.85);
  const rustAccent = mat("Ferrugem discreta", 0x6e3522, { roughness: 0.78, metalness: 0.25 });
  const hornMat = mat("Chifre basalto", 0x261d20, { roughness: 0.56, metalness: 0.16 });
  const eyeSocket = mat("Máscara sombra", 0x171214, { roughness: 0.94 });
  const eyeGlow = glowMat("Olho brasa infernal", 0xff6229, 0xe83b0e, 1.3);

  const root = new T.Group();
  root.name = "Root";

  const core = grp(root, "ChainDevil_Core", [0, 0.74, 0]);
  const chest = grp(core, "ChainDevil_Chest", [0, 0.15, 0.01]);
  const head = grp(chest, "ChainDevil_Head", [0, 0.42, 0.03]);

  // === PELVIS, HEAVY SHACKLE BELT & TATTERED OXBLOOD SKIRT ===
  loft(
    core,
    "Quadril_Diabo",
    [
      { center: [0, -0.06, 0], rx: 0.165, ry: 0.13 },
      { center: [0, 0.05, 0], rx: 0.175, ry: 0.138 },
      { center: [0, 0.16, 0], rx: 0.145, ry: 0.115 },
    ],
    robeDark,
    10,
  );
  // Heavy iron belt ring with forged chain links around waist
  addMesh(
    core,
    "Cinto_Ferro",
    new T.TorusGeometry(0.162, 0.03, 6, 14),
    ironDark,
    [0, 0.125, 0.0],
    [Math.PI / 2, 0, 0],
    [1.06, 0.88, 1],
  );
  box(core, "Fecho_Cinto", [0, 0.125, 0.158], [0.085, 0.08, 0.042], ironChain);
  ell(core, "Rebite_Cinto", [0, 0.125, 0.18], [0.02, 0.02, 0.015], rustAccent, 6);

  // Tattered layered burial-skirt panels (clear dramatic silhouette)
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + 0.25;
    const x = Math.sin(a) * 0.155;
    const z = Math.cos(a) * 0.128;
    plate(
      core,
      `Tira_Manto_${i}`,
      [
        [-0.062, 0.06],
        [0.062, 0.06],
        [0.052, -0.26],
        [0.01, -0.34],
        [-0.056, -0.24],
      ],
      0.016,
      i % 2 === 0 ? robeDark : robeMid,
      [x, 0.04, z],
      [Math.cos(a) * 0.14, a, -Math.sin(a) * 0.14],
      0.004,
    );
  }

  // Two trailing hip chain loops that sway organically on the waist
  const hipChains: Record<"L" | "R", T.Group> = {} as never;
  for (const s of [-1, 1]) {
    const tag = s === -1 ? "R" : "L";
    const hc = grp(core, `ChainDevil_HipChain_${tag}`, [s * 0.18, 0.1, -0.05]);
    for (let k = 0; k < 4; k++) {
      chainLink(
        hc,
        `Elo_Quadril_${tag}_${k}`,
        [s * 0.01 * k, -0.045 - k * 0.075, -0.02 - k * 0.018],
        0.036,
        0.011,
        k % 2 === 0 ? ironChain : ironDark,
        [0.12, k % 2 === 0 ? 0.2 : Math.PI / 2 + 0.2, s * 0.1],
      );
    }
    cone(hc, `Gancho_Quadril_${tag}`, [s * 0.035, -0.34, -0.09], 0.022, 0.075, ironEdge, 5, [
      Math.PI,
      0,
      0,
    ]);
    hipChains[tag] = hc;
  }

  // === GAUNT MUSCULAR TORSO BOUND IN CROSSED IRON CHAINS & SPIKED PAULDRONS ===
  loft(
    chest,
    "Torso_Diabo",
    [
      { center: [0, -0.01, 0], rx: 0.14, ry: 0.112 },
      { center: [0, 0.14, 0.01], rx: 0.195, ry: 0.145 },
      { center: [0, 0.3, 0.015], rx: 0.23, ry: 0.155 },
      { center: [0, 0.39, 0.01], rx: 0.14, ry: 0.115 },
    ],
    skinAsh,
    12,
  );
  // Draped crimson-dark tunic tabard under the heavy forged cross-chains
  plate(
    chest,
    "Tabardo_Frontal",
    [
      [-0.145, 0.34],
      [0.145, 0.34],
      [0.12, 0.0],
      [-0.12, 0.0],
    ],
    0.028,
    robeDark,
    [0, 0.02, 0.125],
    [-0.04, 0, 0],
    0.005,
  );
  plate(
    chest,
    "Tabardo_Dorsal",
    [
      [-0.155, 0.34],
      [0.155, 0.34],
      [0.13, -0.02],
      [-0.13, -0.02],
    ],
    0.026,
    robeDark,
    [0, 0.02, -0.128],
    [0.05, 0, 0],
    0.005,
  );

  // Heavy forged X-chains wrapping chest & back (clear high-contrast steel links!)
  for (const diag of [-1, 1]) {
    for (let i = 0; i < 6; i++) {
      const f = i / 5;
      const x = diag * (-0.17 + f * 0.34);
      const y = 0.04 + f * 0.31;
      chainLink(
        chest,
        `Elo_Peito_${diag}_${i}`,
        [x, y, 0.155 - Math.abs(x) * 0.18],
        0.036,
        0.012,
        i % 2 === 0 ? ironChain : ironEdge,
        [0, i % 2 === 0 ? 0.15 : Math.PI / 2, -diag * 0.72],
      );
      chainLink(
        chest,
        `Elo_Costas_${diag}_${i}`,
        [x, y, -0.152 + Math.abs(x) * 0.18],
        0.036,
        0.012,
        i % 2 === 0 ? ironDark : ironChain,
        [0, i % 2 === 0 ? 0.15 : Math.PI / 2, -diag * 0.72],
      );
    }
  }
  // Heavy iron neck collar / shackle ring
  addMesh(
    chest,
    "Colar_Grilhao",
    new T.TorusGeometry(0.13, 0.026, 6, 14),
    ironDark,
    [0, 0.375, 0.015],
    [Math.PI / 2, 0, 0],
  );
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    cone(
      chest,
      `Espinho_Colar_${i}`,
      [Math.sin(a) * 0.165, 0.39, 0.015 + Math.cos(a) * 0.165],
      0.016,
      0.055,
      ironEdge,
      4,
      [Math.cos(a) * 1.15, 0, -Math.sin(a) * 1.15],
    );
  }

  // === CHAIN-DRAPED HEAD, IRON HOOD MASK, HORNS & BURNING EYES ===
  rod(chest, "Pescoco_Diabo", [0, 0.36, 0.01], [0, 0.44, 0.03], 0.068, 0.062, skinAsh, 8);
  ell(head, "Cranio_Diabo", [0, 0.095, 0.01], [0.135, 0.15, 0.138], skinAsh, 10);
  // Chain-wrapped infernal hood & iron crown bands
  loft(
    head,
    "Capuz_Diabo",
    [
      { center: [0, -0.02, -0.01], rx: 0.145, ry: 0.145 },
      { center: [0, 0.11, -0.02], rx: 0.162, ry: 0.162 },
      { center: [0, 0.23, -0.05], rx: 0.125, ry: 0.13 },
      { center: [0, 0.29, -0.1], rx: 0.045, ry: 0.05 },
    ],
    robeDark,
    10,
  );
  // Iron chain bands bolted across brow and lower jaw (iconic Kyton look!)
  addMesh(
    head,
    "Faixa_Ferro_Testa",
    new T.TorusGeometry(0.14, 0.02, 5, 12),
    ironChain,
    [0, 0.145, 0.005],
    [Math.PI / 2 + 0.1, 0, 0],
  );
  box(head, "Mascara_Queixo", [0, 0.022, 0.122], [0.14, 0.075, 0.052], ironDark, [0.08, 0, 0]);
  box(head, "Grade_Boca_1", [-0.032, 0.022, 0.148], [0.014, 0.068, 0.016], ironEdge);
  box(head, "Grade_Boca_2", [0.0, 0.022, 0.152], [0.014, 0.068, 0.016], ironEdge);
  box(head, "Grade_Boca_3", [0.032, 0.022, 0.148], [0.014, 0.068, 0.016], ironEdge);
  // Burning red-amber eyes under dark eye slit
  box(head, "Fenda_Ocular", [0, 0.098, 0.125], [0.145, 0.042, 0.035], eyeSocket);
  for (const s of [-1, 1]) {
    ell(head, `Olho_${s}`, [s * 0.048, 0.098, 0.142], [0.024, 0.016, 0.014], eyeGlow, 7);
    // Swept infernal devil horns piercing upward through the cowl
    tube(
      head,
      `Chifre_${s}`,
      [
        [s * 0.095, 0.18, 0.01],
        [s * 0.165, 0.27, -0.04],
        [s * 0.195, 0.36, -0.11],
      ],
      [0.036, 0.024, 0.007],
      hornMat,
      6,
      5,
    );
  }

  // === ARMS, SPIKED PAULDRONS, AND ARTICULATED BARBED WHIP-CHAINS ===
  type ArmRig = { shoulder: T.Group; elbow: T.Group; hand: T.Group };
  const arms: Record<"L" | "R", ArmRig> = {} as never;

  for (const s of [-1, 1]) {
    const tag = s === -1 ? "R" : "L";
    const shoulder = grp(chest, `ChainDevil_Shoulder_${tag}`, [s * 0.255, 0.315, 0.01]);
    const elbow = grp(shoulder, `ChainDevil_Elbow_${tag}`, [s * 0.05, -0.25, 0.01]);
    const hand = grp(elbow, `ChainDevil_Hand_${tag}`, [s * 0.02, -0.24, 0.04]);

    // Spiked iron pauldron
    ell(shoulder, `Ombreira_${tag}`, [s * 0.02, 0.03, 0], [0.115, 0.092, 0.11], ironDark, 8);
    addMesh(
      shoulder,
      `Aro_Ombreira_${tag}`,
      new T.TorusGeometry(0.092, 0.018, 5, 10),
      ironChain,
      [s * 0.03, 0.01, 0],
      [0, Math.PI / 2, 0.35 * s],
    );
    cone(shoulder, `Espinho_Ombro_${tag}`, [s * 0.11, 0.09, -0.01], 0.024, 0.095, ironEdge, 5, [
      0,
      0,
      -s * 0.72,
    ]);

    // Gaunt sinewy upper arm & chain-wrapped forearm bracer
    rod(shoulder, `Braco_${tag}`, [0, -0.02, 0], [s * 0.05, -0.25, 0.01], 0.06, 0.052, skinAsh, 8);
    rod(elbow, `Antebraco_${tag}`, [0, 0, 0], [s * 0.02, -0.23, 0.04], 0.058, 0.052, ironDark, 8);
    // Forged shackle cuff rings on forearm
    for (let c = 0; c < 3; c++) {
      addMesh(
        elbow,
        `Algema_${tag}_${c}`,
        new T.TorusGeometry(0.062, 0.015, 5, 10),
        c === 1 ? ironEdge : ironChain,
        [s * 0.015, -0.07 - c * 0.065, 0.015 + c * 0.012],
        [Math.PI / 2 + 0.16, 0, 0],
      );
    }
    // Iron-gloved hand gripping chain
    ell(hand, `Punho_${tag}`, [0, -0.02, 0.02], [0.058, 0.062, 0.062], ironDark, 8);
    arms[tag] = { shoulder, elbow, hand };
  }

  // Primary RIGHT-HAND 4-segment articulated barbed whip-chain (weapon for SRD `chain` 2d4!)
  const chainR0 = grp(arms.R.hand, "Chain_R_0", [0, -0.04, 0.05]);
  const chainR1 = grp(chainR0, "Chain_R_1", [0, -0.2, 0.02]);
  const chainR2 = grp(chainR1, "Chain_R_2", [0, -0.2, 0.02]);
  const chainR3 = grp(chainR2, "Chain_R_3", [0, -0.2, 0.02]);
  const chainRSegs = [chainR0, chainR1, chainR2, chainR3];

  for (let segIdx = 0; segIdx < chainRSegs.length; segIdx++) {
    const seg = chainRSegs[segIdx];
    const linkCount = segIdx === 3 ? 2 : 3;
    for (let li = 0; li < linkCount; li++) {
      const y = -0.032 - li * 0.068;
      chainLink(
        seg,
        `Elo_Chicote_${segIdx}_${li}`,
        [0, y, 0.008 * li],
        0.042,
        0.014,
        (segIdx + li) % 2 === 0 ? ironChain : ironEdge,
        [0.08, (segIdx + li) % 2 === 0 ? 0 : Math.PI / 2, 0],
      );
      if (li === 1) {
        // Forged iron barbs protruding from links for brutal readability
        for (const bs of [-1, 1]) {
          cone(seg, `Farpa_${segIdx}_${bs}`, [bs * 0.052, y, 0.01], 0.014, 0.052, ironEdge, 4, [
            0,
            0,
            -bs * 1.15,
          ]);
        }
      }
    }
  }
  // Spiked forged flail-hook weight at the end of Chain_R_3
  box(chainR3, "Peso_Corrente", [0, -0.17, 0.02], [0.068, 0.085, 0.068], ironDark, [0, 0.4, 0]);
  cone(chainR3, "Ponta_Gancho_A", [0, -0.255, 0.02], 0.036, 0.115, ironEdge, 5, [Math.PI, 0, 0]);
  tube(
    chainR3,
    "Gancho_Curvo_L",
    [
      [0.028, -0.18, 0.02],
      [0.085, -0.22, 0.03],
      [0.068, -0.285, 0.04],
    ],
    [0.022, 0.016, 0.005],
    ironEdge,
    5,
    4,
  );
  tube(
    chainR3,
    "Gancho_Curvo_R",
    [
      [-0.028, -0.18, 0.02],
      [-0.085, -0.22, 0.03],
      [-0.068, -0.285, 0.04],
    ],
    [0.022, 0.016, 0.005],
    ironEdge,
    5,
    4,
  );
  // Exact strike tip at the end of the articulated barbed chain!
  const strikeTip = grp(chainR3, "Strike_Tip", [0, -0.3, 0.03]);
  void strikeTip;

  // Secondary LEFT-HAND 3-segment hanging chain (balances silhouette unmistakably as a Chain Devil)
  const chainL0 = grp(arms.L.hand, "Chain_L_0", [0, -0.04, 0.04]);
  const chainL1 = grp(chainL0, "Chain_L_1", [0, -0.17, 0.01]);
  const chainL2 = grp(chainL1, "Chain_L_2", [0, -0.17, 0.01]);
  const chainLSegs = [chainL0, chainL1, chainL2];
  for (let segIdx = 0; segIdx < chainLSegs.length; segIdx++) {
    const seg = chainLSegs[segIdx];
    for (let li = 0; li < 2; li++) {
      chainLink(
        seg,
        `Elo_Esq_${segIdx}_${li}`,
        [0, -0.035 - li * 0.072, 0],
        0.038,
        0.012,
        (segIdx + li) % 2 === 0 ? ironChain : ironDark,
        [0, (segIdx + li) % 2 === 0 ? 0 : Math.PI / 2, 0],
      );
    }
  }
  cone(chainL2, "Ponta_Corrente_Esq", [0, -0.18, 0], 0.028, 0.09, ironEdge, 5, [Math.PI, 0, 0]);

  // === LEGS & IRON-BOUND BOOTS ===
  type LegRig = { hip: T.Group; knee: T.Group; foot: T.Group };
  const legs: Record<"L" | "R", LegRig> = {} as never;
  for (const s of [-1, 1]) {
    const tag = s === -1 ? "R" : "L";
    const hip = grp(core, `ChainDevil_Hip_${tag}`, [s * 0.115, -0.04, 0]);
    const knee = grp(hip, `ChainDevil_Knee_${tag}`, [0, -0.33, 0.02]);
    const foot = grp(knee, `ChainDevil_Foot_${tag}`, [0, -0.34, -0.01]);

    rod(hip, `Coxa_${tag}`, [0, 0.02, 0], [0, -0.33, 0.02], 0.082, 0.068, leatherDark, 8);
    rod(knee, `Canela_${tag}`, [0, 0, 0], [0, -0.32, -0.01], 0.068, 0.056, ironDark, 8);
    addMesh(
      knee,
      `Grilhao_Tornozelo_${tag}`,
      new T.TorusGeometry(0.066, 0.016, 5, 10),
      ironChain,
      [0, -0.24, 0],
      [Math.PI / 2, 0, 0],
    );
    // Heavy forged boot
    box(foot, `Bota_${tag}`, [0, -0.02, 0.045], [0.105, 0.062, 0.195], ironDark);
    cone(foot, `Bico_Bota_${tag}`, [0, -0.025, 0.155], 0.042, 0.06, ironChain, 4, [
      Math.PI / 2,
      0,
      0,
    ]);
    legs[tag] = { hip, knee, foot };
  }

  const animated: T.Object3D[] = [
    core,
    chest,
    head,
    hipChains.L,
    hipChains.R,
    arms.L.shoulder,
    arms.L.elbow,
    arms.L.hand,
    arms.R.shoulder,
    arms.R.elbow,
    arms.R.hand,
    ...chainRSegs,
    ...chainLSegs,
    legs.L.hip,
    legs.L.knee,
    legs.L.foot,
    legs.R.hip,
    legs.R.knee,
    legs.R.foot,
  ];

  const baseCoreY = 0.74;
  const pose = (clip: string, u: number) => {
    core.position.set(0, baseCoreY, 0);
    core.rotation.set(0.04, 0, 0);
    chest.rotation.set(0.06, -0.14, 0);
    head.rotation.set(-0.04, 0.12, 0);

    // Menacing guard stance: right chain held slightly raised & coiled clear of ground
    arms.R.shoulder.rotation.set(-0.55, 0.15, -0.32);
    arms.R.elbow.rotation.set(-0.85, 0, 0);
    arms.R.hand.rotation.set(0.25, 0, 0);

    arms.L.shoulder.rotation.set(-0.35, -0.18, 0.28);
    arms.L.elbow.rotation.set(-0.72, 0, 0);
    arms.L.hand.rotation.set(0.2, 0, 0);

    // Right whip-chain coiled cleanly above the ground in Idle
    chainR0.rotation.set(0.45, 0, -0.22);
    chainR1.rotation.set(0.52, 0, 0.18);
    chainR2.rotation.set(0.42, 0, 0.25);
    chainR3.rotation.set(0.28, 0, 0.15);

    chainL0.rotation.set(0.35, 0, 0.15);
    chainL1.rotation.set(0.45, 0, -0.15);
    chainL2.rotation.set(0.32, 0, -0.12);

    hipChains.L.rotation.set(0.12, 0, 0.15);
    hipChains.R.rotation.set(0.12, 0, -0.15);

    legs.L.hip.rotation.set(-0.08, 0.08, 0.04);
    legs.L.knee.rotation.set(0.12, 0, 0);
    legs.L.foot.rotation.set(-0.04, 0, 0);

    legs.R.hip.rotation.set(0.1, -0.08, -0.04);
    legs.R.knee.rotation.set(0.08, 0, 0);
    legs.R.foot.rotation.set(-0.14, 0, 0);

    if (clip === "Idle") {
      const th = u * TAU;
      const b = Math.sin(th);
      core.position.y += b * 0.015;
      chest.rotation.x += b * 0.035;
      head.rotation.y += Math.sin(th) * 0.08;
      arms.R.shoulder.rotation.x += b * 0.06;
      arms.L.shoulder.rotation.x -= b * 0.05;
      // Gentle metallic chain sway with wave lag down segments
      chainR0.rotation.z += Math.sin(th) * 0.09;
      chainR1.rotation.z += Math.sin(th - 0.6) * 0.12;
      chainR2.rotation.z += Math.sin(th - 1.2) * 0.15;
      chainR3.rotation.z += Math.sin(th - 1.8) * 0.18;
      chainL0.rotation.z += Math.sin(th + 1.1) * 0.08;
      chainL1.rotation.z += Math.sin(th + 0.5) * 0.12;
      chainL2.rotation.z += Math.sin(th - 0.1) * 0.15;
      hipChains.L.rotation.z += Math.sin(th) * 0.07;
      hipChains.R.rotation.z -= Math.sin(th) * 0.07;
      return;
    }

    if (clip === "Walk") {
      const th = u * TAU;
      const stride = Math.sin(th);
      const liftL = Math.max(0, Math.cos(th));
      const liftR = Math.max(0, -Math.cos(th));

      core.position.y += Math.abs(Math.sin(th)) * 0.036;
      core.rotation.z = stride * 0.055;
      chest.rotation.y = -stride * 0.16;
      head.rotation.y = stride * 0.12;

      legs.L.hip.rotation.set(-0.48 * stride - 0.06, 0, 0.03);
      legs.L.knee.rotation.set(0.12 + 0.62 * liftL, 0, 0);
      legs.L.foot.rotation.set(-0.22 * liftL + 0.25 * stride, 0, 0);

      legs.R.hip.rotation.set(0.48 * stride - 0.06, 0, -0.03);
      legs.R.knee.rotation.set(0.12 + 0.62 * liftR, 0, 0);
      legs.R.foot.rotation.set(-0.22 * liftR - 0.25 * stride, 0, 0);

      arms.R.shoulder.rotation.x = -0.55 + 0.28 * stride;
      arms.L.shoulder.rotation.x = -0.35 - 0.32 * stride;

      // Trailing inertia wave through all chains
      chainR0.rotation.x = 0.45 - 0.22 * stride;
      chainR1.rotation.x = 0.52 - 0.28 * Math.sin(th - 0.5);
      chainR2.rotation.x = 0.42 - 0.34 * Math.sin(th - 1.0);
      chainR3.rotation.x = 0.28 - 0.36 * Math.sin(th - 1.5);

      chainL0.rotation.x = 0.35 + 0.24 * stride;
      chainL1.rotation.x = 0.45 + 0.3 * Math.sin(th - 0.5);
      chainL2.rotation.x = 0.32 + 0.32 * Math.sin(th - 1.0);

      hipChains.L.rotation.x = 0.18 + 0.25 * stride;
      hipChains.R.rotation.x = 0.18 - 0.25 * stride;
      return;
    }

    if (clip === "Attack") {
      // Wide dramatic windup coil back -> crisp explosive forward whip-chain lash peaking at u = 0.46 -> recoil
      const wind = env(u, [
        [0, 0],
        [0.24, 1],
        [0.37, 0],
        [1, 0],
      ]);
      const lash = env(u, [
        [0, 0],
        [0.25, 0],
        [0.46, 1],
        [0.57, 0.72],
        [0.82, 0.16],
        [1, 0],
      ]);
      const follow = env(u, [
        [0, 0],
        [0.44, 0],
        [0.64, 1],
        [0.9, 0.15],
        [1, 0],
      ]);

      core.position.z += -0.09 * wind + 0.18 * lash;
      core.position.y += -0.04 * wind - 0.02 * lash;
      core.rotation.y = -0.38 * wind + 0.34 * lash;
      chest.rotation.x = 0.06 - 0.18 * wind + 0.28 * lash;
      chest.rotation.y = -0.14 - 0.42 * wind + 0.56 * lash;
      head.rotation.y = 0.12 + 0.32 * wind - 0.34 * lash;

      // Right arm draws high & wide back, then snaps straight forward (+Z)
      arms.R.shoulder.rotation.set(
        -0.55 - 1.35 * wind - 0.92 * lash + 0.3 * follow,
        0.15 - 0.45 * wind + 0.12 * lash,
        -0.32 - 0.75 * wind + 0.24 * lash,
      );
      arms.R.elbow.rotation.set(-0.85 - 0.35 * wind + 0.78 * lash, 0, 0);
      arms.R.hand.rotation.set(0.25 - 0.25 * lash, 0, 0);

      // Left arm braces backward as counterweight
      arms.L.shoulder.rotation.set(-0.35 + 0.42 * lash, -0.18, 0.28 + 0.35 * lash);
      arms.L.elbow.rotation.set(-0.72 + 0.22 * lash, 0, 0);
      chainL0.rotation.x = 0.35 - 0.45 * lash;
      chainL1.rotation.x = 0.45 - 0.35 * lash;

      // 4-segment right whip-chain snaps straight along +Z at lash = 1 (pure whip strike, zero grapple!)
      chainR0.rotation.set(0.45 + 0.65 * wind - 0.48 * lash + 0.32 * follow, 0, -0.22 * (1 - lash));
      chainR1.rotation.set(0.52 + 0.72 * wind - 0.52 * lash + 0.44 * follow, 0, 0.18 * (1 - lash));
      chainR2.rotation.set(0.42 + 0.65 * wind - 0.42 * lash + 0.52 * follow, 0, 0.25 * (1 - lash));
      chainR3.rotation.set(0.28 + 0.55 * wind - 0.28 * lash + 0.42 * follow, 0, 0.15 * (1 - lash));

      // Planted lunge stance
      legs.L.hip.rotation.x = -0.08 - 0.26 * lash;
      legs.L.knee.rotation.x = 0.12 + 0.24 * lash;
      legs.R.hip.rotation.x = 0.1 + 0.24 * lash;
      return;
    }

    if (clip === "Hit") {
      const k = env(u, [
        [0, 0],
        [0.24, 1],
        [0.58, 0.4],
        [1, 0],
      ]);
      core.position.z -= 0.12 * k;
      core.position.y -= 0.04 * k;
      chest.rotation.x = 0.06 - 0.34 * k;
      chest.rotation.z = 0.14 * k;
      head.rotation.x = -0.04 - 0.32 * k;
      arms.R.shoulder.rotation.x = -0.55 + 0.42 * k;
      arms.L.shoulder.rotation.x = -0.35 + 0.45 * k;
      chainR0.rotation.x = 0.45 - 0.45 * k;
      chainR1.rotation.x = 0.52 - 0.35 * k;
      return;
    }

    if (clip === "Death") {
      const p1 = smooth01(u / 0.42);
      const p2 = smooth01((u - 0.35) / 0.65);
      // Drop to knees then collapse backwards onto the floor with chains splayed flat
      core.position.y = baseCoreY - 0.28 * p1 - 0.34 * p2;
      core.position.z = -0.14 * p1 - 0.16 * p2;
      core.rotation.x = 0.04 + 0.22 * p1 - 1.56 * p2;
      chest.rotation.x = 0.06 + 0.2 * p1 - 0.14 * p2;
      head.rotation.x = -0.04 + 0.22 * p2;
      head.rotation.z = 0.28 * p2;

      arms.R.shoulder.rotation.set(-0.55 + 0.45 * p2, 0.15, -0.32 - 0.72 * p2);
      arms.R.elbow.rotation.set(-0.85 + 0.65 * p2, 0, 0);
      arms.L.shoulder.rotation.set(-0.35 + 0.35 * p2, -0.18, 0.28 + 0.72 * p2);
      arms.L.elbow.rotation.set(-0.72 + 0.55 * p2, 0, 0);

      // Lay chains out flat alongside the fallen body so nothing pokes below floor
      chainR0.rotation.set(0.45 - 0.35 * p2, 0, -0.22 - 0.2 * p2);
      chainR1.rotation.set(0.52 - 0.42 * p2, 0, 0.18);
      chainR2.rotation.set(0.42 - 0.36 * p2, 0, 0.25);
      chainR3.rotation.set(0.28 - 0.22 * p2, 0, 0.15);
      chainL0.rotation.set(0.35 - 0.25 * p2, 0, 0.15 + 0.2 * p2);
      chainL1.rotation.set(0.45 - 0.35 * p2, 0, -0.15);
      chainL2.rotation.set(0.32 - 0.25 * p2, 0, -0.12);

      hipChains.L.rotation.set(0.12 + 0.9 * p2, 0, 0.25);
      hipChains.R.rotation.set(0.12 + 0.9 * p2, 0, -0.25);

      legs.L.hip.rotation.x = -0.08 + 0.18 * p2;
      legs.L.knee.rotation.x = 0.12 + 0.32 * p1 - 0.18 * p2;
      legs.R.hip.rotation.x = 0.1 + 0.15 * p2;
      legs.R.knee.rotation.x = 0.08 + 0.3 * p1 - 0.16 * p2;
    }
  };

  const clips = bakeCharacterClips(
    root,
    core,
    animated,
    pose,
    {
      Idle: 1.95,
      Walk: 0.84,
      Attack: 1.06,
      Hit: 0.56,
      Death: 1.24,
    },
    32,
  );

  return {
    root,
    clips,
    strikeNodeName: "Strike_Tip",
  };
}
