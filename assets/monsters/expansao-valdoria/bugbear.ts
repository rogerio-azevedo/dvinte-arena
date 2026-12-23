// Bugbear Mercenário (bugbear) — Medium 1x1 stylized KayKit-inspired low-poly miniature.
// Shaggy hulking goblinoid with leather armor, spiked morningstar, and light wooden shield.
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

export function buildBugbear(): BakedModelResult {
  const fur = mat("Pelagem ocre-marrom", 0x8d5b32, { roughness: 0.9 });
  const furDark = mat("Juba sombreada", 0x57341e, { roughness: 0.92 });
  const skin = mat("Pele curtida", 0xb88250, { roughness: 0.85 });
  const snoutDark = mat("Focinho escuro", 0x3b2419, { roughness: 0.84 });
  const leather = mat("Couro de mercenário", 0x4b2e20, { roughness: 0.82 });
  const leatherLight = mat("Couro claro", 0x6f4630, { roughness: 0.83 });
  const cloth = mat("Túnica gasta", 0x302b2a, { roughness: 0.92 });
  const wood = mat("Carvalho do escudo", 0x8b5b34, { roughness: 0.86 });
  const woodDark = mat("Tábua escura", 0x613c20, { roughness: 0.88 });
  const iron = metalMat("Ferro batido", 0x4b545e, 0.56, 0.58);
  const steel = metalMat("Pontas de aço", 0xb7c2ca, 0.36, 0.68);
  const brass = metalMat("Latão gasto", 0xc89545, 0.45, 0.55);
  const ivory = mat("Presas de marfim", 0xefe1be, { roughness: 0.72 });
  const eyeGlow = glowMat("Olho âmbar", 0xffb636, 0xe87b16, 1.05);
  const eyeSocket = mat("Órbita funda", 0x241712, { roughness: 0.94 });

  const root = new T.Group();
  root.name = "Root";

  const core = grp(root, "Bugbear_Core", [0, 0.67, 0]);
  const chest = grp(core, "Bugbear_Chest", [0, 0.16, 0.02]);
  const head = grp(chest, "Bugbear_Head", [0, 0.41, 0.08]);
  const jaw = grp(head, "Bugbear_Jaw", [0, -0.095, 0.07]);

  // === PELVIS, BELT & LEATHER TASSETS ===
  loft(
    core,
    "Quadril_Peludo",
    [
      { center: [0, -0.05, 0], rx: 0.21, ry: 0.165 },
      { center: [0, 0.06, 0.01], rx: 0.235, ry: 0.185 },
      { center: [0, 0.16, 0.01], rx: 0.225, ry: 0.175 },
    ],
    cloth,
    12,
  );
  addMesh(
    core,
    "Cinto_Mercenario",
    new T.TorusGeometry(0.215, 0.036, 7, 16),
    leather,
    [0, 0.125, 0.01],
    [Math.PI / 2, 0, 0],
    [1.08, 0.88, 1],
  );
  box(core, "Fivela_Cinto", [0, 0.125, 0.215], [0.11, 0.082, 0.036], brass);
  box(core, "Pino_Fivela", [0, 0.125, 0.232], [0.048, 0.044, 0.018], iron);

  // Leather battle-skirt tassets around hips
  plate(
    core,
    "Aba_Frontal",
    [
      [-0.12, 0.09],
      [0.12, 0.09],
      [0.14, -0.14],
      [0, -0.18],
      [-0.14, -0.14],
    ],
    0.024,
    leather,
    [0, 0.01, 0.195],
    [0.14, 0, 0],
    0.006,
  );
  plate(
    core,
    "Aba_Traseira",
    [
      [-0.15, 0.09],
      [0.15, 0.09],
      [0.16, -0.13],
      [-0.16, -0.13],
    ],
    0.024,
    leather,
    [0, 0.01, -0.175],
    [-0.15, 0, 0],
    0.006,
  );
  for (const s of [-1, 1]) {
    plate(
      core,
      `Aba_Lateral_${s > 0 ? "L" : "R"}`,
      [
        [-0.1, 0.09],
        [0.1, 0.09],
        [0.11, -0.12],
        [-0.11, -0.12],
      ],
      0.022,
      leatherLight,
      [s * 0.23, 0.02, 0.01],
      [0, Math.PI / 2, -s * 0.16],
      0.005,
    );
  }

  // === BROAD BARREL CHEST, LEATHER JERKIN & SHAGGY MANE ===
  loft(
    chest,
    "Torso_Corpulento",
    [
      { center: [0, -0.02, 0], rx: 0.225, ry: 0.175 },
      { center: [0, 0.13, 0.02], rx: 0.285, ry: 0.215 },
      { center: [0, 0.29, 0.02], rx: 0.315, ry: 0.225, ridge: 0.04 },
      { center: [0, 0.39, 0.0], rx: 0.235, ry: 0.175 },
    ],
    leather,
    14,
  );
  // Quilted leather chest reinforcement & diagonal baldric
  plate(
    chest,
    "Peitoral_Couro",
    [
      [-0.19, 0.34],
      [0, 0.36],
      [0.19, 0.34],
      [0.21, 0.14],
      [0.14, 0.01],
      [-0.14, 0.01],
      [-0.21, 0.14],
    ],
    0.036,
    leatherLight,
    [0, 0.01, 0.205],
    [-0.08, 0, 0],
    0.01,
  );
  for (const y of [0.27, 0.17, 0.08]) {
    for (const s of [-1, 1]) {
      ell(chest, `Rebite_Peito_${s}_${y}`, [s * 0.145, y, 0.228], [0.016, 0.016, 0.012], brass, 7);
    }
  }
  rod(chest, "Bandoleira", [-0.21, 0.35, 0.16], [0.19, 0.03, 0.21], 0.032, 0.032, leather, 8);
  ell(chest, "Broche_Bandoleira", [0.01, 0.21, 0.235], [0.045, 0.045, 0.02], brass, 9);

  // Shaggy fur ruff/mane bursting from collar and upper back
  ell(chest, "Juba_Gola", [0, 0.37, -0.02], [0.31, 0.125, 0.24], furDark, 12);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    const x = Math.cos(a) * 0.25;
    const z = Math.sin(a) * 0.19 - 0.02;
    tube(
      chest,
      `Tufo_Juba_${i}`,
      [
        [x * 0.85, 0.38, z * 0.85],
        [x * 1.18, 0.32, z * 1.15],
        [x * 1.32, 0.22, z * 1.25],
      ],
      [0.062, 0.046, 0.01],
      i % 2 ? fur : furDark,
      6,
      6,
    );
  }
  // Upper-back hunch tufts
  for (const s of [-1, 0, 1]) {
    tube(
      chest,
      `Tufo_Costas_${s}`,
      [
        [s * 0.11, 0.34, -0.17],
        [s * 0.14, 0.28, -0.26],
        [s * 0.15, 0.18, -0.29],
      ],
      [0.07, 0.05, 0.012],
      furDark,
      6,
      6,
    );
  }

  // === SHAGGY BUGBEAR HEAD (BROAD MUZZLE, TUSKS, LONG TUFTED EARS) ===
  ell(head, "Cranio_Peludo", [0, 0.075, -0.01], [0.195, 0.178, 0.178], fur, 13);
  ell(head, "Topete_Juba", [0, 0.185, -0.045], [0.175, 0.115, 0.16], furDark, 11);
  // Cheek ruffs (iconic bear-goblin sideburns!)
  for (const s of [-1, 1]) {
    tube(
      head,
      `Bochecha_Peluda_${s}`,
      [
        [s * 0.14, 0.03, 0.02],
        [s * 0.23, -0.02, 0.03],
        [s * 0.25, -0.09, 0.01],
      ],
      [0.068, 0.052, 0.012],
      furDark,
      6,
      6,
    );
  }
  // Heavy furrowed brow ridge
  ell(head, "Arco_Superciliar", [0, 0.105, 0.135], [0.165, 0.048, 0.075], furDark, 10, [0.18, 0, 0]);
  // Snout & broad bear-goblin nose
  ell(head, "Focinho", [0, -0.005, 0.145], [0.115, 0.078, 0.095], skin, 11);
  ell(head, "Nariz_Escuro", [0, 0.02, 0.228], [0.055, 0.038, 0.034], snoutDark, 9);
  for (const s of [-1, 1]) {
    // Deep sockets + glowing amber eyes
    ell(head, `Orbita_${s}`, [s * 0.075, 0.062, 0.155], [0.045, 0.034, 0.026], eyeSocket, 8);
    ell(head, `Olho_${s}`, [s * 0.075, 0.062, 0.174], [0.026, 0.02, 0.014], eyeGlow, 8);
    // Wide pointed furry bugbear ears!
    tube(
      head,
      `Orelha_${s}`,
      [
        [s * 0.165, 0.08, -0.01],
        [s * 0.29, 0.145, -0.035],
        [s * 0.41, 0.175, -0.05],
      ],
      [0.058, 0.042, 0.008],
      skin,
      8,
      6,
      0.7,
    );
    tube(
      head,
      `Tufo_Orelha_${s}`,
      [
        [s * 0.15, 0.105, -0.025],
        [s * 0.27, 0.165, -0.05],
      ],
      [0.038, 0.016],
      furDark,
      5,
      6,
    );
  }
  // Jaw + prominent lower tusks
  ell(jaw, "Mandibula", [0, -0.018, 0.055], [0.112, 0.052, 0.088], skin, 10);
  ell(jaw, "Barba_Queixo", [0, -0.048, 0.06], [0.092, 0.038, 0.068], furDark, 9);
  for (const s of [-1, 1]) {
    tube(
      jaw,
      `Presa_${s}`,
      [
        [s * 0.068, 0.01, 0.112],
        [s * 0.078, 0.058, 0.128],
        [s * 0.068, 0.095, 0.122],
      ],
      [0.022, 0.015, 0.003],
      ivory,
      6,
      6,
    );
  }

  // === ARMS (FURRY MUSCULAR ARMS + LEATHER PAULDRONS & BRACERS) ===
  const arms: Record<"L" | "R", { shoulder: T.Group; elbow: T.Group; hand: T.Group }> = {} as never;
  for (const s of [-1, 1]) {
    const tag = s === -1 ? "R" : "L";
    const shoulder = grp(chest, `Bugbear_Shoulder_${tag}`, [s * 0.34, 0.295, 0.01]);
    const elbow = grp(shoulder, `Bugbear_Elbow_${tag}`, [0, -0.29, 0]);
    const hand = grp(elbow, `Bugbear_Hand_${tag}`, [0, -0.255, 0]);

    // Layered leather pauldron with brass rivets
    ell(shoulder, `Ombreira_Couro_${tag}`, [s * 0.02, 0.035, 0], [0.155, 0.115, 0.155], leather, 10, [0, 0, -s * 0.24]);
    ell(shoulder, `Faixa_Ombreira_${tag}`, [s * 0.035, -0.02, 0], [0.15, 0.055, 0.145], leatherLight, 10, [0, 0, -s * 0.24]);
    ell(shoulder, `Rebite_Ombreira_${tag}`, [s * 0.08, 0.045, 0.11], [0.018, 0.018, 0.014], brass, 7);

    // Muscular furry upper arm
    loft(
      shoulder,
      `Braco_Superior_${tag}`,
      [
        { center: [0, -0.02, 0], rx: 0.108, ry: 0.105 },
        { center: [0, -0.15, 0.008], rx: 0.115, ry: 0.108 },
        { center: [0, -0.28, 0], rx: 0.09, ry: 0.088 },
      ],
      fur,
      10,
    );
    ell(elbow, `Cotovelo_${tag}`, [0, 0, 0], [0.085, 0.082, 0.085], furDark, 9);

    // Forearm + leather bracer
    loft(
      elbow,
      `Antebraco_${tag}`,
      [
        { center: [0, -0.02, 0], rx: 0.088, ry: 0.085 },
        { center: [0, -0.14, 0.008], rx: 0.086, ry: 0.082 },
        { center: [0, -0.24, 0], rx: 0.072, ry: 0.07 },
      ],
      fur,
      10,
    );
    rod(elbow, `Bracadeira_${tag}`, [0, -0.1, 0], [0, -0.225, 0], 0.095, 0.082, leather, 9);
    rod(elbow, `Aro_Bracadeira_${tag}`, [0, -0.11, 0], [0, -0.132, 0], 0.099, 0.099, brass, 9);

    // Chunky clawed goblinoid fist
    ell(hand, `Punho_${tag}`, [0, -0.03, 0.01], [0.082, 0.078, 0.078], skin, 9);
    box(hand, `Dedos_${tag}`, [0, -0.068, 0.032], [0.108, 0.068, 0.074], skin);

    arms[tag] = { shoulder, elbow, hand };
  }

  // === MORNINGSTAR IN RIGHT HAND (MAÇA-ESTRELA) ===
  // Held angled up-forward-outward in ready mercenary guard so spiked head reads unmistakably in Idle & Attack.
  const morningstar = grp(arms.R.hand, "Maca_Estrela", [0, -0.04, 0.02], [0.95, -0.15, -0.26]);
  // Ashwood haft + leather grip + brass pommel
  rod(morningstar, "Cabo_Maca", [0, -0.18, 0], [0, 0.56, 0], 0.032, 0.036, woodDark, 8);
  rod(morningstar, "Empunhadura_Maca", [0, -0.12, 0], [0, 0.12, 0], 0.038, 0.038, leather, 8);
  ell(morningstar, "Pomo_Maca", [0, -0.195, 0], [0.048, 0.04, 0.048], brass, 8);
  rod(morningstar, "Colar_Ferro_Maca", [0, 0.44, 0], [0, 0.57, 0], 0.044, 0.056, iron, 8);

  // Heavy spiked iron head
  const headY = 0.65;
  addMesh(morningstar, "Cabeca_Maca", new T.IcosahedronGeometry(0.118, 1), iron, [0, headY, 0]);
  addMesh(morningstar, "Aro_Cabeca_Maca", new T.TorusGeometry(0.115, 0.018, 6, 12), brass, [0, headY, 0], [Math.PI / 2, 0, 0]);
  // 12 radial steel spikes + crown spike
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    const dx = Math.cos(a);
    const dz = Math.sin(a);
    rod(
      morningstar,
      `Espinho_Eq_${i}`,
      [dx * 0.09, headY, dz * 0.09],
      [dx * 0.215, headY, dz * 0.215],
      0.028,
      0.003,
      steel,
      5,
    );
  }
  for (const row of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + Math.PI / 4;
      const dx = Math.cos(a) * 0.72;
      const dz = Math.sin(a) * 0.72;
      const dy = row * 0.68;
      rod(
        morningstar,
        `Espinho_Diag_${row}_${i}`,
        [dx * 0.09, headY + dy * 0.09, dz * 0.09],
        [dx * 0.205, headY + dy * 0.205, dz * 0.205],
        0.025,
        0.003,
        steel,
        5,
      );
    }
  }
  rod(morningstar, "Espinho_Topo", [0, headY + 0.095, 0], [0, headY + 0.235, 0], 0.03, 0.003, steel, 6);
  const strikeTip = grp(morningstar, "Strike_Tip", [0, headY + 0.14, 0]);
  void strikeTip;

  // === LIGHT WOODEN SHIELD ON LEFT FOREARM (ESCUDO LEVE DE MADEIRA) ===
  const shield = grp(arms.L.elbow, "Escudo_Madeira", [0.115, -0.155, 0.055], [0.05, 1.25, -0.1]);
  // Round wooden plank disk (radius 0.265)
  addMesh(
    shield,
    "Disco_Madeira",
    new T.CylinderGeometry(0.255, 0.262, 0.032, 12),
    wood,
    [0, 0, 0],
    [Math.PI / 2, 0, 0],
  );
  // Distinct vertical wooden plank reliefs + seam ribs for unmistakable wood readability
  for (const px of [-0.145, -0.048, 0.048, 0.145]) {
    const h = Math.sqrt(Math.max(0.01, 0.235 * 0.235 - px * px)) * 1.92;
    box(shield, `Tabua_${px}`, [px, 0, 0.018], [0.084, h, 0.012], px < 0 !== (Math.abs(px) > 0.1) ? wood : woodDark);
  }
  // Iron rim ring + brass studs + domed iron boss
  addMesh(shield, "Aro_Escudo", new T.TorusGeometry(0.258, 0.022, 6, 14), iron, [0, 0, 0.005]);
  ell(shield, "Umbo_Ferro", [0, 0, 0.032], [0.082, 0.082, 0.048], iron, 10);
  ell(shield, "Pino_Umbo", [0, 0, 0.072], [0.025, 0.025, 0.02], brass, 8);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    ell(shield, `Rebite_Escudo_${i}`, [Math.cos(a) * 0.22, Math.sin(a) * 0.22, 0.028], [0.016, 0.016, 0.012], brass, 6);
  }

  // === STURDY PLANTED LEGS & LEATHER BOOTS ===
  const legs: Record<"L" | "R", { hip: T.Group; knee: T.Group; foot: T.Group }> = {} as never;
  for (const s of [-1, 1]) {
    const tag = s === -1 ? "R" : "L";
    const hip = grp(core, `Bugbear_Hip_${tag}`, [s * 0.135, -0.04, 0]);
    const knee = grp(hip, `Bugbear_Knee_${tag}`, [0, -0.31, 0]);
    const foot = grp(knee, `Bugbear_Foot_${tag}`, [0, -0.28, 0]);

    loft(
      hip,
      `Coxa_${tag}`,
      [
        { center: [0, 0, 0], rx: 0.118, ry: 0.115 },
        { center: [0, -0.15, 0.01], rx: 0.112, ry: 0.108 },
        { center: [0, -0.3, 0], rx: 0.092, ry: 0.09 },
      ],
      fur,
      10,
    );
    ell(knee, `Joelho_${tag}`, [0, 0, 0.018], [0.09, 0.085, 0.092], leather, 9);
    // Heavy mercenary leather boot
    loft(
      knee,
      `Cano_Bota_${tag}`,
      [
        { center: [0, -0.03, 0], rx: 0.106, ry: 0.105 },
        { center: [0, -0.14, 0], rx: 0.088, ry: 0.088 },
        { center: [0, -0.27, 0.005], rx: 0.085, ry: 0.088 },
      ],
      leather,
      10,
    );
    rod(knee, `Dobra_Bota_${tag}`, [0, -0.04, 0], [0, -0.095, 0], 0.114, 0.108, leatherLight, 10);
    // Foot planted cleanly at y ≈ -0.045 local -> total height ~0.67 down to y=0
    ell(foot, `Bota_${tag}`, [0, -0.008, 0.045], [0.096, 0.056, 0.148], leather, 10);
    box(foot, `Sola_${tag}`, [0, -0.048, 0.046], [0.19, 0.026, 0.285], cloth);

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
    const windup = atk ? env(u, [[0, 0], [0.24, 1], [0.42, 0], [1, 0]]) : 0;
    const strike = atk ? env(u, [[0, 0], [0.24, 0], [0.46, 1], [0.62, 0.55], [1, 0]]) : 0;
    const recoil = hit ? env(u, [[0, 0], [0.26, 1], [0.55, 0.45], [1, 0]]) : 0;
    const fall = death ? smooth01((u - 0.1) / 0.78) : 0;
    const stagger = death ? env(u, [[0, 0], [0.22, 1], [0.45, 0], [1, 0]]) : 0;

    // Core stance & motion
    core.position.y += (walk ? 0.026 * Math.abs(Math.sin(cyc)) : 0.012 * breath) - 0.045 * windup - 0.02 * strike - 0.03 * recoil - 0.54 * fall;
    core.position.z += 0.22 * strike - 0.08 * windup - 0.1 * recoil - 0.08 * stagger;
    core.rotation.set(
      0.06 + 0.14 * strike - 0.1 * windup - 0.16 * recoil + 0.1 * stagger + 1.38 * fall,
      -0.38 * windup + 0.45 * strike + 0.18 * recoil + (walk ? 0.09 * Math.sin(cyc) : 0),
      (walk ? 0.045 * Math.sin(cyc) : 0) + 0.28 * fall + 0.1 * recoil,
    );

    // Chest
    chest.rotation.set(
      0.1 + 0.03 * breath - 0.18 * windup + 0.24 * strike - 0.22 * recoil + 0.18 * fall,
      -0.44 * windup + 0.56 * strike + (walk ? -0.1 * Math.sin(cyc) : 0),
      -0.1 * windup + 0.08 * strike,
    );

    // Head & fierce jaw snarl
    head.rotation.set(
      -0.08 - 0.03 * breath - 0.1 * windup + 0.16 * strike - 0.24 * recoil - 0.25 * fall,
      0.24 * windup - 0.22 * strike + (idle ? 0.1 * Math.sin(cyc * 0.5) : 0) + 0.2 * recoil,
      0.04 * breath + 0.22 * fall,
    );
    jaw.rotation.x = 0.05 + 0.34 * Math.max(windup * 0.5, strike) + 0.22 * recoil + 0.28 * fall;

    // Legs (natural combat stance + periodic walk gait)
    for (const [idx, tag] of (["R", "L"] as const).entries()) {
      const s = tag === "R" ? -1 : 1;
      const g = walk ? Math.sin(cyc + idx * Math.PI) : 0;
      const lift = walk ? Math.max(0, Math.cos(cyc + idx * Math.PI)) : 0;
      const lungeStep = tag === "L" ? 0.34 * strike - 0.14 * windup : -0.26 * strike + 0.18 * windup;
      legs[tag].hip.rotation.set(
        -0.12 - 0.48 * g - lungeStep + 0.18 * recoil - 0.2 * fall,
        s * 0.08,
        s * (0.07 + 0.12 * fall),
      );
      legs[tag].knee.rotation.set(
        0.22 + 0.52 * lift + (tag === "L" ? 0.25 * strike : 0.12 * windup) + 0.25 * fall,
        0,
        0,
      );
      legs[tag].foot.rotation.set(-0.1 + 0.18 * g - 0.2 * lift, 0, -s * 0.06);
    }

    // Right arm (Morningstar — ready mercenary guard in idle, high windup -> brutal forward-diagonal smash;
    // splays outward along floor in Death so morningstar head doesn't prop the body up!)
    const rSwingWalk = walk ? Math.sin(cyc) : 0;
    arms.R.shoulder.rotation.set(
      -0.38 + 0.05 * breath + 0.3 * rSwingWalk - 2.15 * windup - 1.18 * strike + 0.38 * recoil - 0.85 * fall,
      -0.14 - 0.38 * windup + 0.42 * strike,
      -0.36 - 0.4 * windup + 0.2 * strike - 0.3 * recoil - 0.95 * fall,
    );
    arms.R.elbow.rotation.set(
      -0.78 - 0.14 * Math.max(0, rSwingWalk) - 0.42 * windup + 0.66 * strike - 0.2 * recoil + 0.55 * fall,
      0,
      0,
    );
    arms.R.hand.rotation.set(
      -0.08 - 0.36 * windup + 0.72 * strike - 0.65 * fall,
      0.1 * strike,
      0.08 * strike,
    );

    // Left arm (Wooden Shield — guarded forward-outward, braces firmly during strike/hit, lays flat in Death)
    const lSwingWalk = walk ? -Math.sin(cyc) : 0;
    arms.L.shoulder.rotation.set(
      -0.68 - 0.04 * breath + 0.24 * lSwingWalk - 0.28 * windup + 0.24 * strike - 0.32 * recoil - 0.42 * fall,
      0.34 + 0.32 * windup - 0.28 * strike + 0.24 * recoil,
      0.24 + 0.18 * windup + 0.12 * strike + 0.95 * fall,
    );
    arms.L.elbow.rotation.set(-0.92 - 0.15 * windup + 0.16 * strike - 0.25 * recoil + 0.62 * fall, 0, 0);
    arms.L.hand.rotation.set(0, 0, 0);
  };

  const clips = bakeCharacterClips(root, core, animated, pose, {
    Idle: 2.2,
    Walk: 0.92,
    Attack: 1.0,
    Hit: 0.48,
    Death: 1.28,
  });

  return { root, clips, strikeNodeName: "Strike_Tip" };
}
