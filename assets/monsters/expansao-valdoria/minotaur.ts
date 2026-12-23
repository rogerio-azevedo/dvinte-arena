// Minotauro da Passagem (minotaur) — Large 2x2 stylized KayKit-inspired low-poly miniature.
// Imposing bull-headed monstrous humanoid with sweeping curved ivory horns, bronze nose ring,
// shaggy shoulder mane, hooved ungulate legs, and a massive two-handed Greataxe coordinated via 2-bone IK.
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
  solveTwoBoneChainDown,
  tube,
  type BakedModelResult,
} from "./lib";

export function buildMinotaur(): BakedModelResult {
  const hide = mat("Couro taurino mogno", 0x7c432b, { roughness: 0.85 });
  const hideLight = mat("Focinho castanho", 0x9f6446, { roughness: 0.85 });
  const mane = mat("Pelagem espresso", 0x3b2119, { roughness: 0.92 });
  const muzzleDark = mat("Narina escura", 0x2a1a16, { roughness: 0.82 });
  const hornBase = mat("Base do chifre", 0x362d27, { roughness: 0.78 });
  const hornIvory = mat("Chifre marfim", 0xeadbb8, { roughness: 0.68 });
  const hoof = mat("Casco negro", 0x201c1c, { roughness: 0.58, metalness: 0.12 });
  const leather = mat("Arnês de couro", 0x452a1e, { roughness: 0.82 });
  const sash = mat("Faixa carmim", 0x822c26, { roughness: 0.88 });
  const wood = mat("Cabo de freixo", 0x5c3923, { roughness: 0.84 });
  const iron = metalMat("Aço forjado", 0x48525c, 0.52, 0.62);
  const edge = metalMat("Gume polido", 0xc8d4db, 0.32, 0.72);
  const brass = metalMat("Bronze antigo", 0xc99444, 0.44, 0.58);
  const eyeGlow = glowMat("Olho brasa", 0xff9a36, 0xe05d14, 1.15);
  const eyeSocket = mat("Sombra ocular", 0x221410, { roughness: 0.94 });

  const root = new T.Group();
  root.name = "Root";

  // Powerful broad-shouldered Large brute (scaled to targetHeight 1.78 u)
  const core = grp(root, "Minotaur_Core", [0, 0.88, 0]);
  const chest = grp(core, "Minotaur_Chest", [0, 0.2, 0.02]);
  const head = grp(chest, "Minotaur_Head", [0, 0.44, 0.14]);
  const jaw = grp(head, "Minotaur_Jaw", [0, -0.105, 0.12]);
  const tail = grp(core, "Minotaur_Tail", [0, 0.04, -0.22]);

  // === PELVIS, BRONZE WAR BELT, CRIMSON SASH & LEATHER FAULDS ===
  loft(
    core,
    "Quadril_Taurino",
    [
      { center: [0, -0.05, 0], rx: 0.25, ry: 0.2 },
      { center: [0, 0.08, 0.01], rx: 0.275, ry: 0.215 },
      { center: [0, 0.21, 0.01], rx: 0.255, ry: 0.2 },
    ],
    hide,
    12,
  );
  addMesh(
    core,
    "Faixa_Cintura",
    new T.TorusGeometry(0.26, 0.048, 7, 16),
    sash,
    [0, 0.16, 0.01],
    [Math.PI / 2, 0, 0],
    [1.08, 0.88, 1],
  );
  addMesh(
    core,
    "Cinto_Guerra",
    new T.TorusGeometry(0.27, 0.036, 6, 16),
    leather,
    [0, 0.135, 0.01],
    [Math.PI / 2, 0, 0],
    [1.08, 0.88, 1],
  );
  box(core, "Fivela_Minotauro", [0, 0.14, 0.265], [0.145, 0.11, 0.045], brass);
  box(core, "Centro_Fivela", [0, 0.14, 0.285], [0.068, 0.056, 0.022], iron);

  // Layered warrior kilt / leather faulds
  plate(
    core,
    "Saia_Frontal",
    [
      [-0.14, 0.11],
      [0.14, 0.11],
      [0.17, -0.19],
      [0, -0.26],
      [-0.17, -0.19],
    ],
    0.03,
    sash,
    [0, 0.0, 0.24],
    [0.12, 0, 0],
    0.008,
  );
  plate(
    core,
    "Saia_Traseira",
    [
      [-0.18, 0.11],
      [0.18, 0.11],
      [0.2, -0.19],
      [-0.2, -0.19],
    ],
    0.03,
    leather,
    [0, 0.0, -0.22],
    [-0.14, 0, 0],
    0.008,
  );
  for (const s of [-1, 1]) {
    plate(
      core,
      `Placa_Quadril_${s > 0 ? "L" : "R"}`,
      [
        [-0.12, 0.11],
        [0.12, 0.11],
        [0.14, -0.16],
        [0, -0.2],
        [-0.14, -0.16],
      ],
      0.028,
      leather,
      [s * 0.285, 0.02, 0.01],
      [0, Math.PI / 2, -s * 0.18],
      0.006,
    );
    ell(core, `Rebite_Quadril_${s}`, [s * 0.305, 0.01, 0.01], [0.022, 0.028, 0.028], brass, 7);
  }

  // Tufted bovine tail
  tube(
    tail,
    "Cauda_Taurina",
    [
      [0, 0, 0],
      [0, -0.14, -0.15],
      [0, -0.32, -0.19],
      [0, -0.44, -0.14],
    ],
    [0.042, 0.032, 0.024, 0.016],
    hide,
    8,
    6,
  );
  ell(tail, "Tufo_Cauda", [0, -0.47, -0.13], [0.056, 0.092, 0.056], mane, 8);

  // === BROAD MUSCULAR BULL TORSO, SHAGGY MANE & LEATHER HARNESS ===
  loft(
    chest,
    "Torso_Musculoso",
    [
      { center: [0, -0.02, 0], rx: 0.255, ry: 0.2 },
      { center: [0, 0.16, 0.03], rx: 0.355, ry: 0.255 },
      { center: [0, 0.36, 0.03], rx: 0.425, ry: 0.285, ridge: 0.08 },
      { center: [0, 0.5, -0.02], rx: 0.31, ry: 0.24 },
    ],
    hide,
    14,
  );
  // Sculpted pectoral mass
  for (const s of [-1, 1]) {
    ell(chest, `Peitoral_${s}`, [s * 0.155, 0.29, 0.215], [0.165, 0.125, 0.1], hideLight, 10);
  }
  // Massive bull neck hump & shaggy shoulder fur mane
  ell(chest, "Giba_Taurina", [0, 0.45, -0.08], [0.34, 0.22, 0.26], mane, 12, [-0.15, 0, 0]);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    const x = Math.cos(a) * 0.31;
    const z = Math.sin(a) * 0.22 - 0.04;
    tube(
      chest,
      `Juba_Touro_${i}`,
      [
        [x * 0.85, 0.48, z * 0.85],
        [x * 1.18, 0.39, z * 1.18],
        [x * 1.28, 0.25, z * 1.26],
      ],
      [0.08, 0.058, 0.012],
      mane,
      6,
      6,
    );
  }
  // Crossed leather battle harness + bronze medallion
  rod(chest, "Arnes_1", [-0.27, 0.44, 0.19], [0.23, 0.02, 0.245], 0.044, 0.044, leather, 8);
  rod(chest, "Arnes_2", [0.27, 0.44, 0.19], [-0.23, 0.02, 0.245], 0.044, 0.044, leather, 8);
  addMesh(chest, "Medalhao_Peito", new T.CylinderGeometry(0.082, 0.082, 0.032, 10), brass, [0, 0.24, 0.28], [Math.PI / 2, 0, 0]);
  ell(chest, "Centro_Medalhao", [0, 0.24, 0.3], [0.038, 0.038, 0.022], iron, 8);

  // === ICONIC BOVINE HEAD, SWEEPING CURVED HORNS & BRASS NOSE RING ===
  // Broad bull cranium & snout
  ell(head, "Cranio_Bovino", [0, 0.085, -0.02], [0.215, 0.195, 0.215], hide, 12);
  ell(head, "Topete_Bovino", [0, 0.205, -0.03], [0.2, 0.115, 0.185], mane, 10);
  // Long tapering bovine muzzle
  loft(
    head,
    "Focinho_Bovino",
    [
      { center: [0, 0.02, 0.11], rx: 0.165, ry: 0.135 },
      { center: [0, -0.025, 0.24], rx: 0.135, ry: 0.105, flatBottom: 0.85 },
      { center: [0, -0.048, 0.35], rx: 0.118, ry: 0.085, flatBottom: 0.82 },
    ],
    hideLight,
    12,
    "z",
  );
  // Broad dark bull nostrils & gleaming brass nose ring!
  ell(head, "Ponta_Focinho", [0, -0.042, 0.365], [0.115, 0.072, 0.048], muzzleDark, 10);
  for (const s of [-1, 1]) {
    ell(head, `Narina_${s}`, [s * 0.056, -0.032, 0.402], [0.026, 0.024, 0.018], hoof, 7);
  }
  addMesh(head, "Argola_Nariz", new T.TorusGeometry(0.068, 0.016, 7, 16), brass, [0, -0.105, 0.39], [0.22, 0, 0]);

  // Heavy lower jaw + beard tuft
  ell(jaw, "Mandibula_Bovina", [0, -0.028, 0.11], [0.115, 0.055, 0.155], hide, 10);
  ell(jaw, "Barba_Touro", [0, -0.075, 0.16], [0.068, 0.055, 0.068], mane, 8);

  // Heavy brow ridges, blazing amber eyes, bovine ears, and HUGE SWEEPING CURVED HORNS!
  ell(head, "Testa_Touro", [0, 0.125, 0.13], [0.195, 0.062, 0.105], mane, 10, [0.18, 0, 0]);
  for (const s of [-1, 1]) {
    ell(head, `Orbita_M_${s}`, [s * 0.118, 0.062, 0.155], [0.046, 0.036, 0.036], eyeSocket, 8, [0, s * 0.42, 0]);
    ell(head, `Olho_M_${s}`, [s * 0.132, 0.062, 0.172], [0.028, 0.022, 0.018], eyeGlow, 8, [0, s * 0.42, 0]);

    // Swept horizontal bovine ears under horn bases
    tube(
      head,
      `Orelha_Bovina_${s}`,
      [
        [s * 0.185, 0.095, -0.03],
        [s * 0.32, 0.07, -0.05],
        [s * 0.41, 0.03, -0.04],
      ],
      [0.058, 0.046, 0.014],
      hide,
      6,
      6,
      0.55,
    );

    // MASSIVE SWEEPING CURVED BULL HORNS (dark root -> bright curved ivory -> sharp forward-upward tip!)
    tube(
      head,
      `Base_Chifre_${s}`,
      [
        [s * 0.155, 0.175, -0.01],
        [s * 0.3, 0.21, 0.01],
        [s * 0.41, 0.195, 0.06],
      ],
      [0.088, 0.074, 0.064],
      hornBase,
      7,
      8,
    );
    tube(
      head,
      `Chifre_${s}`,
      [
        [s * 0.39, 0.198, 0.055],
        [s * 0.54, 0.215, 0.155],
        [s * 0.56, 0.34, 0.28],
        [s * 0.44, 0.495, 0.34],
      ],
      [0.066, 0.054, 0.034, 0.006],
      hornIvory,
      10,
      8,
    );
    // Decorative brass horn ring on one side for mercenary/labyrinth character!
    if (s === 1) {
      addMesh(head, "Anel_Chifre", new T.TorusGeometry(0.064, 0.014, 6, 12), brass, [0.43, 0.2, 0.08], [0.2, 0.9, 0.3]);
    }
  }

  // === MUSCULAR ARMS (RIGHT ARM DRIVES GREATAXE; LEFT ARM SOLVED VIA 2-BONE IK ONTO LOWER HAFT!) ===
  const upperArmLen = 0.42;
  const lowerArmLen = 0.38;
  const arms: Record<"L" | "R", { shoulder: T.Group; elbow: T.Group; hand: T.Group }> = {} as never;
  for (const s of [-1, 1]) {
    const tag = s === -1 ? "R" : "L";
    const shoulder = grp(chest, `Minotaur_Shoulder_${tag}`, [s * 0.44, 0.36, 0.02]);
    const elbow = grp(shoulder, `Minotaur_Elbow_${tag}`, [0, -upperArmLen, 0]);
    const hand = grp(elbow, `Minotaur_Hand_${tag}`, [0, -lowerArmLen, 0]);

    // Heavy armored bull pauldron on right shoulder, shaggy mane & leather strap on left
    if (tag === "R") {
      ell(shoulder, "Ombreira_Bronze_R", [-0.03, 0.045, 0], [0.195, 0.15, 0.19], leather, 10, [0, 0, 0.28]);
      addMesh(shoulder, "Aro_Ombreira_R", new T.TorusGeometry(0.165, 0.022, 6, 12), brass, [-0.04, 0.02, 0], [Math.PI / 2, 0.28, 0]);
      rod(shoulder, "Cravo_Ombreira", [-0.08, 0.14, 0], [-0.15, 0.25, 0], 0.036, 0.004, iron, 6);
    } else {
      ell(shoulder, "Ombro_Peludo_L", [0.02, 0.035, 0], [0.165, 0.14, 0.165], mane, 10);
    }

    loft(
      shoulder,
      `Braco_M_${tag}`,
      [
        { center: [0, -0.02, 0], rx: 0.135, ry: 0.13 },
        { center: [0, -0.19, 0.01], rx: 0.142, ry: 0.135 },
        { center: [0, -upperArmLen + 0.01, 0], rx: 0.112, ry: 0.11 },
      ],
      hide,
      10,
    );
    ell(elbow, `Cotovelo_M_${tag}`, [0, 0, 0], [0.108, 0.105, 0.108], hide, 9);
    loft(
      elbow,
      `Antebraco_M_${tag}`,
      [
        { center: [0, -0.02, 0], rx: 0.115, ry: 0.11 },
        { center: [0, -0.18, 0.008], rx: 0.108, ry: 0.102 },
        { center: [0, -lowerArmLen + 0.01, 0], rx: 0.088, ry: 0.086 },
      ],
      hide,
      10,
    );
    // Studded war bracers
    rod(elbow, `Bracadeira_M_${tag}`, [0, -0.14, 0], [0, -0.31, 0], 0.118, 0.1, leather, 9);
    rod(elbow, `Aro_Bracadeira_M_${tag}`, [0, -0.15, 0], [0, -0.18, 0], 0.123, 0.123, brass, 9);

    ell(hand, `Punho_M_${tag}`, [0, -0.02, 0.01], [0.102, 0.096, 0.096], hideLight, 9);
    arms[tag] = { shoulder, elbow, hand };
  }

  // === MASSIVE TWO-HANDED GREATAXE (MACHADO GRANDE — SRD 3d6!) ===
  // Upright-diagonal across the front torso: giant steel bearded blade held high-right with cutting edge
  // gleaming forward (+Z) and lower haft crossing cleanly to the left hand so both fists lock firmly onto the shaft!
  const axe = grp(arms.R.hand, "Machado_Grande", [0, -0.02, 0.04], [1.44, 0.06, 0.88]);
  // Long heavy ashwood haft (total length 1.56 u)
  rod(axe, "Cabo_Machado", [0, -0.78, 0], [0, 0.78, 0], 0.04, 0.044, wood, 9);
  rod(axe, "Empunhadura_Dir", [0, -0.12, 0], [0, 0.12, 0], 0.048, 0.048, leather, 9);
  rod(axe, "Empunhadura_Esq", [0, -0.62, 0], [0, -0.38, 0], 0.048, 0.048, leather, 9);
  ell(axe, "Pomo_Machado", [0, -0.8, 0], [0.062, 0.052, 0.062], brass, 8);
  rod(axe, "Colar_Superior", [0, 0.36, 0], [0, 0.76, 0], 0.058, 0.064, iron, 8);
  rod(axe, "Aro_Machado_1", [0, 0.38, 0], [0, 0.42, 0], 0.068, 0.068, brass, 8);
  rod(axe, "Aro_Machado_2", [0, 0.72, 0], [0, 0.76, 0], 0.068, 0.068, brass, 8);
  rod(axe, "Ponta_Topo_Machado", [0, 0.76, 0], [0, 0.96, 0], 0.042, 0.004, edge, 6);

  // Huge sweeping primary battle-axe blade (points toward +Z in axe local space -> slashes forward!)
  plate(
    axe,
    "Lamina_Principal",
    [
      [0.02, 0.42],
      [0.24, 0.32],
      [0.37, 0.24],
      [0.42, 0.45],
      [0.41, 0.68],
      [0.32, 0.86],
      [0.18, 0.76],
      [0.02, 0.68],
    ],
    0.036,
    iron,
    [0, 0, 0],
    [0, -Math.PI / 2, 0],
    0.009,
  );
  // Gleaming honed crescent cutting edge along front arc of blade
  plate(
    axe,
    "Gume_Principal",
    [
      [0.34, 0.25],
      [0.42, 0.23],
      [0.48, 0.46],
      [0.47, 0.7],
      [0.36, 0.89],
      [0.29, 0.85],
      [0.38, 0.67],
      [0.39, 0.45],
    ],
    0.018,
    edge,
    [0, 0, 0],
    [0, -Math.PI / 2, 0],
    0.005,
  );
  // Counter-balanced spiked rear fluke blade (back of axe head)
  plate(
    axe,
    "Contra_Lamina",
    [
      [-0.02, 0.46],
      [-0.18, 0.41],
      [-0.27, 0.56],
      [-0.16, 0.7],
      [-0.02, 0.66],
    ],
    0.03,
    iron,
    [0, 0, 0],
    [0, -Math.PI / 2, 0],
    0.008,
  );

  // Left-hand grip anchor on lower haft + strike tip on blade edge
  const gripL = grp(axe, "Grip_L", [0, -0.44, 0]);
  const strikeTip = grp(axe, "Strike_Tip", [0, 0.56, 0.47]);
  void strikeTip;

  // === MUSCULAR HOOVED UNGULATE BULL LEGS ===
  const legs: Record<"L" | "R", { hip: T.Group; knee: T.Group; hock: T.Group; hoof: T.Group }> = {} as never;
  for (const s of [-1, 1]) {
    const tag = s === -1 ? "R" : "L";
    const hip = grp(core, `Minotaur_Hip_${tag}`, [s * 0.185, -0.05, 0]);
    const knee = grp(hip, `Minotaur_Knee_${tag}`, [0, -0.38, 0.08]);
    const hock = grp(knee, `Minotaur_Hock_${tag}`, [0, -0.29, -0.1]);
    const hoofGrp = grp(hock, `Minotaur_Hoof_${tag}`, [0, -0.16, 0.05]);

    // Muscular upper thigh
    loft(
      hip,
      `Coxa_M_${tag}`,
      [
        { center: [0, 0, 0], rx: 0.155, ry: 0.155 },
        { center: [0, -0.19, 0.04], rx: 0.145, ry: 0.14 },
        { center: [0, -0.37, 0.075], rx: 0.112, ry: 0.112 },
      ],
      hide,
      10,
    );
    ell(knee, `Joelho_M_${tag}`, [0, 0, 0.018], [0.11, 0.105, 0.112], hideLight, 9);
    // Angled bovine shin descending back to hock
    rod(knee, `Canela_M_${tag}`, [0, 0, 0], [0, -0.29, -0.1], 0.105, 0.078, hide, 9);
    ell(hock, `Jarrete_${tag}`, [0, 0, -0.015], [0.088, 0.088, 0.095], mane, 8);
    // Shaggy fetlock tuft above cloven hoof
    rod(hock, `Metatarso_M_${tag}`, [0, 0, 0], [0, -0.16, 0.05], 0.086, 0.096, mane, 9);
    // Heavy cloven bull hoof (distinct twin-cloven front notch!)
    for (const hs of [-1, 1]) {
      addMesh(
        hoofGrp,
        `Casco_${tag}_${hs}`,
        new T.CylinderGeometry(0.058, 0.072, 0.09, 7),
        hoof,
        [hs * 0.056, -0.045, 0.032],
        [0.08, 0, 0],
      );
    }
    box(hoofGrp, `Sola_Casco_${tag}`, [0, -0.082, 0.02], [0.21, 0.025, 0.19], hoof);

    legs[tag] = { hip, knee, hock, hoof: hoofGrp };
  }

  const animated: T.Object3D[] = [
    core,
    chest,
    head,
    jaw,
    tail,
    arms.L.shoulder,
    arms.L.elbow,
    arms.L.hand,
    arms.R.shoulder,
    arms.R.elbow,
    arms.R.hand,
    axe,
    legs.L.hip,
    legs.L.knee,
    legs.L.hock,
    legs.L.hoof,
    legs.R.hip,
    legs.R.knee,
    legs.R.hock,
    legs.R.hoof,
  ];
  const restPos = animated.map((n) => n.position.clone());
  const axeBaseRot = axe.rotation.clone();
  const gripTarget = new T.Vector3();
  const leftPole = new T.Vector3();

  const pose = (mode: string, u: number) => {
    animated.forEach((n, i) => {
      n.position.copy(restPos[i]);
      n.rotation.set(0, 0, 0);
    });
    axe.rotation.copy(axeBaseRot);

    const cyc = u * TAU;
    const idle = mode === "Idle";
    const walk = mode === "Walk";
    const atk = mode === "Attack";
    const hit = mode === "Hit";
    const death = mode === "Death";

    const breath = idle ? Math.sin(cyc) : 0;
    const windup = atk ? env(u, [[0, 0], [0.3, 1], [0.44, 0], [1, 0]]) : 0;
    const cleave = atk ? env(u, [[0, 0], [0.28, 0], [0.484, 1], [0.64, 0.58], [1, 0]]) : 0;
    const recoil = hit ? env(u, [[0, 0], [0.28, 1], [0.6, 0.38], [1, 0]]) : 0;
    const fall = death ? smooth01((u - 0.12) / 0.8) : 0;
    const kneel = death ? env(u, [[0, 0], [0.26, 1], [0.55, 0], [1, 0]]) : 0;

    // Core heavy hooved stance; topples cleanly sideways onto floor in Death so torso, horns & hooves settle on y = 0.
    core.position.y +=
      (walk ? 0.036 * Math.abs(Math.sin(cyc)) : 0.016 * breath) -
      0.06 * windup -
      0.035 * cleave -
      0.04 * recoil -
      0.16 * kneel -
      0.72 * fall;
    core.position.z += -0.11 * windup + 0.28 * cleave - 0.1 * recoil;
    core.rotation.set(
      0.05 - 0.12 * windup + 0.16 * cleave - 0.16 * recoil + 0.16 * kneel + 0.18 * fall,
      -0.38 * windup + 0.44 * cleave + (walk ? 0.09 * Math.sin(cyc) : 0) + 0.16 * recoil + 0.22 * fall,
      (walk ? 0.05 * Math.sin(cyc) : 0) + 1.44 * fall + 0.09 * recoil,
    );

    // Massive muscular chest
    chest.rotation.set(
      0.09 + 0.03 * breath - 0.2 * windup + 0.28 * cleave - 0.2 * recoil - 0.06 * fall,
      -0.44 * windup + 0.56 * cleave + (walk ? -0.1 * Math.sin(cyc) : 0),
      -0.08 * windup + 0.08 * cleave - 0.08 * fall,
    );

    // Bovine head lowers horns aggressively into cleave, snorts in idle
    head.rotation.set(
      -0.06 - 0.04 * breath + 0.12 * windup + 0.22 * cleave - 0.28 * recoil + 0.12 * fall,
      0.24 * windup - 0.22 * cleave + (idle ? 0.08 * Math.sin(cyc * 0.5) : 0) + 0.18 * recoil,
      0.03 * breath - 0.16 * fall,
    );
    jaw.rotation.x = 0.04 + 0.26 * Math.max(windup * 0.5, cleave) + 0.2 * recoil + 0.24 * fall;
    tail.rotation.set(0.14 + 0.1 * cleave - 0.1 * windup + 0.25 * fall, (idle || walk ? 0.22 * Math.sin(cyc) : 0) + 0.25 * recoil, 0);

    // Right arm drives the massive two-handed greataxe:
    // Idle = blade upright-diagonal in clear frontal silhouette with both hands locked on haft;
    // Windup = hoisted high overhead-back;
    // Cleave = sweeping downward-forward chop across target;
    // Death = right arm extends forward (+Z) parallel to ground plane, axe resting flat along the floor (NEVER propping body up!).
    const walkBob = walk ? Math.sin(cyc) : 0;
    arms.R.shoulder.rotation.set(
      -0.48 + 0.05 * breath + 0.16 * walkBob - 1.62 * windup - 0.72 * cleave + 0.36 * recoil - 1.02 * fall,
      0.62 - 0.56 * windup + 0.22 * cleave - 0.45 * fall,
      0.16 - 0.52 * windup + 0.06 * cleave - 0.22 * recoil + 0.12 * fall,
    );
    arms.R.elbow.rotation.set(
      -0.96 - 0.06 * breath - 0.12 * walkBob - 0.12 * windup + 0.68 * cleave - 0.2 * recoil + 0.72 * fall,
      0,
      0,
    );
    arms.R.hand.rotation.set(
      -0.06 - 0.22 * windup + 0.6 * cleave,
      0.08 * cleave,
      0.06 - 0.14 * windup + 0.18 * cleave,
    );
    axe.rotation.set(
      axeBaseRot.x - 0.58 * windup + 0.74 * cleave - 1.38 * fall,
      axeBaseRot.y - 0.1 * cleave,
      axeBaseRot.z - 0.48 * windup - 0.76 * cleave - 0.86 * fall,
    );

    // Hooved ungulate legs; relax straight along floor plane in Death
    for (const [idx, tag] of (["R", "L"] as const).entries()) {
      const s = tag === "R" ? -1 : 1;
      const g = walk ? Math.sin(cyc + idx * Math.PI) : 0;
      const lift = walk ? Math.max(0, Math.cos(cyc + idx * Math.PI)) : 0;
      const step = tag === "L" ? 0.32 * cleave - 0.14 * windup : -0.24 * cleave + 0.18 * windup;
      legs[tag].hip.rotation.set(
        -0.16 - 0.42 * g - step + 0.15 * recoil + (tag === "R" ? 0.08 : -0.22) * fall,
        s * 0.1,
        s * 0.08 + (tag === "R" ? 0.16 : -0.24) * fall,
      );
      legs[tag].knee.rotation.set(
        0.24 + 0.48 * lift + (tag === "L" ? 0.2 * cleave : 0.12 * windup) + 0.35 * kneel + 0.12 * fall,
        0,
        0,
      );
      legs[tag].hock.rotation.set(-0.14 - 0.22 * lift - 0.12 * kneel - 0.06 * fall, 0, 0);
      legs[tag].hoof.rotation.set(0.06 + 0.18 * g + 0.15 * fall, 0, -s * 0.06);
    }

    // Solve left arm via exact 2-bone IK onto `Grip_L` on the lower greataxe shaft!
    // During Death collapse, smoothly release grip so left arm drapes across torso onto the floor.
    if (fall < 0.4) {
      root.updateMatrixWorld(true);
      gripL.getWorldPosition(gripTarget);
      leftPole.set(0.75, -0.25, -0.45).applyQuaternion(chest.getWorldQuaternion(new T.Quaternion()));
      solveTwoBoneChainDown(arms.L.shoulder, arms.L.elbow, gripTarget, leftPole, upperArmLen, lowerArmLen);
    } else {
      const tRel = smooth01((fall - 0.4) / 0.6);
      root.updateMatrixWorld(true);
      gripL.getWorldPosition(gripTarget);
      leftPole.set(0.75, -0.25, -0.45).applyQuaternion(chest.getWorldQuaternion(new T.Quaternion()));
      solveTwoBoneChainDown(arms.L.shoulder, arms.L.elbow, gripTarget, leftPole, upperArmLen, lowerArmLen);
      const qSh = arms.L.shoulder.quaternion.clone();
      const qEl = arms.L.elbow.quaternion.clone();
      arms.L.shoulder.quaternion.copy(qSh).slerp(new T.Quaternion().setFromEuler(new T.Euler(-0.68, -0.22, -0.52)), tRel);
      arms.L.elbow.quaternion.copy(qEl).slerp(new T.Quaternion().setFromEuler(new T.Euler(-0.42, 0, 0)), tRel);
    }
  };

  const clips = bakeCharacterClips(root, core, animated, pose, {
    Idle: 2.5,
    Walk: 1.08,
    Attack: 1.24,
    Hit: 0.54,
    Death: 1.42,
  });

  return { root, clips, strikeNodeName: "Strike_Tip" };
}
