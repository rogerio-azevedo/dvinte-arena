// Múmia (mummy) — Medium 1x1 stylized KayKit-inspired low-poly miniature.
// Aged layered linen burial wrappings, discreet ancient gold & lapis funerary collar and cuffs,
// trailing tattered bandages, heavy bandaged fists, stiff relentless stride, and crushing slam.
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

export function buildMummy(): BakedModelResult {
  const linenLight = mat("Linho envelhecido", 0xd8c7a3, { roughness: 0.92 });
  const linenMid = mat("Linho ocre-poeira", 0xb8a37b, { roughness: 0.94 });
  const linenDark = mat("Linho sombreado", 0x8a7554, { roughness: 0.95 });
  const wrapShadow = mat("Fenda escura", 0x2a2119, { roughness: 0.96 });
  const gold = metalMat("Ouro funerário", 0xc99c3e, 0.42, 0.65);
  const bronze = metalMat("Bronze antigo", 0x876332, 0.52, 0.52);
  const lapis = mat("Lápis-lazúli", 0x225566, { roughness: 0.55, metalness: 0.14 });
  const eyeGlow = glowMat("Olho tumular âmbar", 0xffd257, 0xe8931a, 1.15);

  const root = new T.Group();
  root.name = "Root";

  const core = grp(root, "Mummy_Core", [0, 0.65, 0]);
  const chest = grp(core, "Mummy_Chest", [0, 0.14, 0.01]);
  const head = grp(chest, "Mummy_Head", [0, 0.38, 0.03]);
  const jaw = grp(head, "Mummy_Jaw", [0, -0.068, 0.045]);

  // === BANDAGED PELVIS, FUNERARY BELT & TATTERED TABARD ===
  loft(
    core,
    "Quadril_Enfaixado",
    [
      { center: [0, -0.05, 0], rx: 0.165, ry: 0.135 },
      { center: [0, 0.05, 0], rx: 0.18, ry: 0.148 },
      { center: [0, 0.14, 0], rx: 0.162, ry: 0.132 },
    ],
    linenMid,
    11,
  );
  // Layered bandage rings around hips
  for (let i = 0; i < 3; i++) {
    addMesh(
      core,
      `Faixa_Quadril_${i}`,
      new T.TorusGeometry(0.168 - i * 0.004, 0.024, 6, 14),
      i % 2 === 0 ? linenLight : linenDark,
      [0, -0.01 + i * 0.055, 0],
      [Math.PI / 2 + (i % 2 ? 0.08 : -0.07), 0, 0],
      [1.06, 0.88, 1],
    );
  }
  // Discreet ancient funerary gold-and-lapis waist clasp & linen tabard
  box(core, "Fivela_Funeraria", [0, 0.115, 0.152], [0.095, 0.068, 0.03], gold);
  box(core, "Incrusto_Cinto", [0, 0.115, 0.168], [0.048, 0.038, 0.012], lapis);
  plate(
    core,
    "Estandarte_Cintura",
    [
      [-0.072, 0.09],
      [0.072, 0.09],
      [0.064, -0.22],
      [0.015, -0.27],
      [-0.025, -0.23],
      [-0.064, -0.26],
    ],
    0.018,
    linenLight,
    [0, 0.01, 0.155],
    [0.12, 0, 0],
    0.004,
  );
  plate(
    core,
    "Detalhe_Estandarte",
    [
      [-0.036, 0.06],
      [0.036, 0.06],
      [0.032, -0.15],
      [-0.032, -0.15],
    ],
    0.022,
    lapis,
    [0, 0.01, 0.162],
    [0.12, 0, 0],
    0.002,
  );
  // Trailing loose waist bandage tail
  const tailBandage = grp(core, "Mummy_Bandage_Waist", [-0.17, 0.08, -0.06]);
  tube(
    tailBandage,
    "Faixa_Solta_Cintura",
    [
      [0, 0, 0],
      [-0.06, -0.14, -0.05],
      [-0.03, -0.32, -0.09],
      [-0.08, -0.44, -0.07],
    ],
    [0.032, 0.026, 0.022, 0.012],
    linenLight,
    7,
    5,
    0.35,
  );

  // === BROAD BANDAGED TORSO & DISCREET FUNERARY PECTORAL COLLAR ===
  loft(
    chest,
    "Torso_Enfaixado",
    [
      { center: [0, -0.02, 0], rx: 0.158, ry: 0.128 },
      { center: [0, 0.13, 0.015], rx: 0.205, ry: 0.158 },
      { center: [0, 0.28, 0.015], rx: 0.228, ry: 0.165 },
      { center: [0, 0.36, 0.005], rx: 0.152, ry: 0.12 },
    ],
    linenMid,
    12,
  );
  // Crisscrossing thick linen wrappings around chest
  for (let i = 0; i < 4; i++) {
    const y = 0.04 + i * 0.078;
    const rx = 0.172 + (i >= 2 ? 0.042 : i * 0.018);
    addMesh(
      chest,
      `Faixa_Torso_${i}`,
      new T.TorusGeometry(rx, 0.025, 6, 14),
      i % 2 === 0 ? linenLight : linenDark,
      [0, y, 0.01],
      [Math.PI / 2 + (i % 2 === 0 ? 0.13 : -0.11), 0, 0],
      [1.04, 0.8, 1],
    );
  }
  // Diagonal chest sash bandage
  rod(chest, "Faixa_Diagonal_1", [-0.18, 0.31, 0.12], [0.16, 0.04, 0.15], 0.032, 0.032, linenLight, 7);
  rod(chest, "Faixa_Diagonal_2", [0.18, 0.31, -0.1], [-0.15, 0.05, -0.13], 0.03, 0.03, linenDark, 7);

  // Discreet ancient gold-and-lapis broad funerary collar (usekh)
  addMesh(
    chest,
    "Colar_Ouro",
    new T.TorusGeometry(0.168, 0.026, 6, 16),
    gold,
    [0, 0.33, 0.015],
    [Math.PI / 2 + 0.18, 0, 0],
    [1.12, 0.92, 1],
  );
  addMesh(
    chest,
    "Colar_Lapis",
    new T.TorusGeometry(0.194, 0.018, 6, 16),
    lapis,
    [0, 0.305, 0.025],
    [Math.PI / 2 + 0.24, 0, 0],
    [1.14, 0.9, 1],
  );
  ell(chest, "Amuleto_Peito", [0, 0.255, 0.175], [0.042, 0.052, 0.02], gold, 8);
  ell(chest, "Pedra_Amuleto", [0, 0.255, 0.19], [0.022, 0.028, 0.012], lapis, 7);
  rod(chest, "Pescoco_Enfaixado", [0, 0.33, 0.01], [0, 0.41, 0.025], 0.072, 0.068, linenDark, 8);

  // === WRAPPED CRANIUM, SUNKEN GLOWING EYE SLITS & GOLD BROW-BAND ===
  ell(head, "Cranio_Mumia", [0, 0.078, 0], [0.148, 0.158, 0.152], linenLight, 11);
  // Layered crisscrossing head wrappings
  for (let i = 0; i < 3; i++) {
    addMesh(
      head,
      `Faixa_Cabeca_${i}`,
      new T.TorusGeometry(0.144, 0.022, 6, 14),
      i === 1 ? linenDark : linenMid,
      [0, 0.03 + i * 0.052, 0],
      [Math.PI / 2 + (i - 1) * 0.14, 0, (i - 1) * 0.08],
      [1.02, 1.02, 1],
    );
  }
  // Discreet weathered gold funerary brow-band + subtle serpent/scarab crest
  addMesh(
    head,
    "Diadema_Funerario",
    new T.TorusGeometry(0.148, 0.015, 6, 16),
    gold,
    [0, 0.132, 0.005],
    [Math.PI / 2 + 0.08, 0, 0],
  );
  ell(head, "Selo_Testa", [0, 0.142, 0.15], [0.026, 0.034, 0.018], bronze, 7);
  ell(head, "Gema_Testa", [0, 0.142, 0.164], [0.014, 0.018, 0.01], lapis, 6);

  // Dark gap between linen wrappings revealing burning amber tomb-eyes
  box(head, "Fenda_Olhos", [0, 0.076, 0.126], [0.155, 0.044, 0.045], wrapShadow);
  for (const s of [-1, 1]) {
    ell(head, `Olho_Mumia_${s}`, [s * 0.052, 0.078, 0.148], [0.022, 0.014, 0.012], eyeGlow, 7);
  }
  // Wrapped lower jaw with shadowed mouth slit
  ell(jaw, "Mandibula_Mumia", [0, -0.012, 0.042], [0.095, 0.052, 0.082], linenMid, 9);
  box(jaw, "Fenda_Boca", [0, 0.018, 0.092], [0.078, 0.024, 0.028], wrapShadow);
  // Trailing loose head bandage ribbon at rear
  tube(
    head,
    "Faixa_Solta_Nuca",
    [
      [0.06, 0.09, -0.14],
      [0.11, -0.02, -0.2],
      [0.08, -0.18, -0.22],
    ],
    [0.028, 0.022, 0.01],
    linenLight,
    6,
    5,
    0.35,
  );

  // === HEAVY BANDAGED ARMS, GOLD CUFFS & CRUSHING FISTS ===
  const arms: Record<"L" | "R", { shoulder: T.Group; elbow: T.Group; hand: T.Group }> = {} as never;
  for (const s of [-1, 1]) {
    const tag = s === -1 ? "R" : "L";
    const shoulder = grp(chest, `Mummy_Shoulder_${tag}`, [s * 0.255, 0.285, 0.01]);
    const elbow = grp(shoulder, `Mummy_Elbow_${tag}`, [0, -0.255, 0]);
    const hand = grp(elbow, `Mummy_Hand_${tag}`, [0, -0.245, 0]);

    ell(shoulder, `Ombro_Faixa_${tag}`, [s * 0.015, 0.01, 0], [0.092, 0.086, 0.09], linenLight, 9);
    loft(
      shoulder,
      `Braco_Mumia_${tag}`,
      [
        { center: [0, -0.01, 0], rx: 0.078, ry: 0.076 },
        { center: [0, -0.13, 0], rx: 0.074, ry: 0.072 },
        { center: [0, -0.25, 0], rx: 0.066, ry: 0.065 },
      ],
      linenMid,
      9,
    );
    addMesh(shoulder, `Anel_Braco_${tag}`, new T.TorusGeometry(0.076, 0.015, 6, 12), bronze, [0, -0.12, 0], [Math.PI / 2, 0, 0]);
    ell(elbow, `Cotovelo_Mumia_${tag}`, [0, 0, 0], [0.068, 0.066, 0.068], linenDark, 8);
    loft(
      elbow,
      `Antebraco_Mumia_${tag}`,
      [
        { center: [0, -0.01, 0], rx: 0.068, ry: 0.066 },
        { center: [0, -0.13, 0.005], rx: 0.074, ry: 0.072 },
        { center: [0, -0.24, 0.01], rx: 0.07, ry: 0.068 },
      ],
      linenLight,
      9,
    );
    // Ancient gold burial wrist cuff
    rod(elbow, `Bracelete_Ouro_${tag}`, [0, -0.16, 0.005], [0, -0.23, 0.01], 0.074, 0.072, gold, 8);
    // Dangling bandage tail off each forearm
    tube(
      elbow,
      `Faixa_Braco_${tag}`,
      [
        [s * 0.055, -0.11, -0.04],
        [s * 0.1, -0.24, -0.09],
        [s * 0.07, -0.36, -0.07],
      ],
      [0.025, 0.019, 0.009],
      linenMid,
      5,
      5,
      0.35,
    );

    // Heavy bandaged fists (Str 24 slam!)
    ell(hand, `Punho_Mumia_${tag}`, [0, -0.055, 0.02], [0.088, 0.082, 0.086], linenLight, 9);
    box(hand, `Nos_Punho_${tag}`, [0, -0.055, 0.085], [0.12, 0.062, 0.04], linenDark);
    box(hand, `Faixa_Ouro_Mao_${tag}`, [0, -0.05, 0.102], [0.11, 0.028, 0.016], bronze);

    arms[tag] = { shoulder, elbow, hand };
  }

  grp(arms.R.hand, "Strike_Tip", [0, -0.06, 0.14]);

  // === STIFF BANDAGED LEGS & WRAPPED FEET ===
  const legs: Record<"L" | "R", { hip: T.Group; knee: T.Group; foot: T.Group }> = {} as never;
  for (const s of [-1, 1]) {
    const tag = s === -1 ? "R" : "L";
    const hip = grp(core, `Mummy_Hip_${tag}`, [s * 0.108, -0.03, 0]);
    const knee = grp(hip, `Mummy_Knee_${tag}`, [0, -0.295, 0.015]);
    const foot = grp(knee, `Mummy_Foot_${tag}`, [0, -0.29, -0.01]);

    loft(
      hip,
      `Coxa_Mumia_${tag}`,
      [
        { center: [0, 0, 0], rx: 0.092, ry: 0.094 },
        { center: [0, -0.15, 0.008], rx: 0.086, ry: 0.088 },
        { center: [0, -0.29, 0.015], rx: 0.074, ry: 0.076 },
      ],
      linenMid,
      9,
    );
    addMesh(hip, `Faixa_Coxa_${tag}`, new T.TorusGeometry(0.088, 0.016, 5, 10), linenLight, [0, -0.16, 0.008], [Math.PI / 2 + 0.12, 0, 0]);
    ell(knee, `Joelho_Mumia_${tag}`, [0, 0, 0.01], [0.074, 0.072, 0.074], linenDark, 8);
    loft(
      knee,
      `Canela_Mumia_${tag}`,
      [
        { center: [0, -0.01, 0], rx: 0.074, ry: 0.076 },
        { center: [0, -0.15, -0.005], rx: 0.07, ry: 0.072 },
        { center: [0, -0.285, -0.01], rx: 0.066, ry: 0.068 },
      ],
      linenLight,
      9,
    );
    addMesh(knee, `Faixa_Canela_${tag}`, new T.TorusGeometry(0.072, 0.014, 5, 10), linenDark, [0, -0.15, -0.005], [Math.PI / 2 - 0.14, 0, 0]);
    ell(foot, `Pe_Mumia_${tag}`, [0, -0.024, 0.055], [0.078, 0.044, 0.125], linenMid, 9);
    legs[tag] = { hip, knee, foot };
  }

  const animated: T.Object3D[] = [
    core,
    chest,
    head,
    jaw,
    tailBandage,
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
    // Heavy tormented slam timing
    const windup = atk ? env(u, [[0, 0], [0.3, 1], [0.46, 0], [1, 0]]) : 0;
    const slam = atk ? env(u, [[0, 0], [0.31, 0], [0.47, 1], [0.68, 0.5], [1, 0]]) : 0;
    const recoil = hit ? env(u, [[0, 0], [0.3, 1], [0.64, 0.34], [1, 0]]) : 0;
    const buckle = death ? env(u, [[0, 0], [0.24, 1], [0.54, 0], [1, 0]]) : 0;
    const fall = death ? smooth01((u - 0.12) / 0.8) : 0;

    // Stiff, inexorable tomb-guardian stance; topples rigidly forward flat onto ground in Death
    core.position.y +=
      (walk ? 0.03 * Math.abs(Math.sin(cyc)) : 0.012 * breath) +
      0.03 * windup -
      0.045 * slam -
      0.025 * recoil -
      0.14 * buckle -
      0.56 * fall;
    core.position.z += -0.09 * windup + 0.28 * slam - 0.07 * recoil + 0.16 * fall;
    core.rotation.set(
      0.06 - 0.12 * windup + 0.24 * slam - 0.12 * recoil + 0.16 * buckle + 1.44 * fall,
      -0.38 * windup + 0.44 * slam + (walk ? 0.08 * Math.sin(cyc) : 0) + 0.1 * recoil + 0.1 * fall,
      (walk ? 0.095 * Math.sin(cyc) : 0) + 0.16 * fall + 0.06 * recoil,
    );

    chest.rotation.set(
      0.07 + 0.025 * breath - 0.18 * windup + 0.26 * slam - 0.14 * recoil - 0.1 * fall,
      -0.36 * windup + 0.44 * slam + (walk ? -0.06 * Math.sin(cyc) : 0),
      0.04 * breath - 0.06 * windup + 0.06 * slam,
    );

    // Subtle tormented head tilt in Idle, grim glare in Attack
    head.rotation.set(
      -0.04 - 0.03 * breath - 0.12 * windup + 0.14 * slam - 0.18 * recoil - 0.26 * fall,
      (idle ? 0.1 * Math.sin(cyc) : 0) + 0.22 * windup - 0.18 * slam + 0.12 * recoil + 0.55 * fall,
      (idle ? 0.07 * Math.sin(cyc * 2) : 0) - 0.14 * fall,
    );
    jaw.rotation.x = 0.05 + 0.34 * Math.max(windup * 0.7, slam) + 0.18 * recoil + 0.22 * fall;
    tailBandage.rotation.set(0.08 + (walk ? 0.2 * Math.sin(cyc) : 0.06 * breath) + 0.25 * slam, 0, 0.12 * Math.cos(cyc));

    // Arms held rigidly semi-outstretched forward in Mummy guard; right fist delivers crushing overhead-forward slam
    const walkArm = walk ? Math.sin(cyc) : 0;
    arms.R.shoulder.rotation.set(
      -0.68 + 0.04 * breath + 0.16 * walkArm - 1.48 * windup - 0.94 * slam + 0.28 * recoil + 0.38 * fall,
      -0.1 - 0.36 * windup + 0.38 * slam + 0.12 * fall,
      -0.12 - 0.44 * windup + 0.14 * slam - 0.2 * recoil - 0.85 * fall,
    );
    arms.R.elbow.rotation.set(
      -0.46 - 0.04 * breath - 0.26 * windup + 0.38 * slam - 0.14 * recoil + 0.42 * fall,
      0,
      0,
    );
    arms.R.hand.rotation.set(0.08 - 0.22 * windup + 0.26 * slam, 0, 0);

    arms.L.shoulder.rotation.set(
      -0.78 - 0.04 * breath - 0.16 * walkArm + 0.28 * windup - 0.45 * slam + 0.25 * recoil + 0.4 * fall,
      0.14 + 0.18 * windup - 0.24 * slam - 0.12 * fall,
      0.14 + 0.18 * windup + 0.12 * slam + 0.24 * recoil + 0.88 * fall,
    );
    arms.L.elbow.rotation.set(-0.38 - 0.14 * windup + 0.18 * slam + 0.36 * fall, 0, 0);
    arms.L.hand.rotation.set(0.06 + 0.14 * slam, 0, 0);

    // Stiff, deliberate mummy legs (minimal knee bend in Walk for unmistakable rigid shambling!)
    for (const [idx, tag] of (["R", "L"] as const).entries()) {
      const s = tag === "R" ? -1 : 1;
      const g = walk ? Math.sin(cyc + idx * Math.PI) : 0;
      const lift = walk ? Math.max(0, Math.cos(cyc + idx * Math.PI)) : 0;
      const step = tag === "L" ? 0.24 * slam - 0.1 * windup : -0.18 * slam + 0.12 * windup;
      legs[tag].hip.rotation.set(
        -0.06 - 0.34 * g - step + 0.1 * recoil + 0.14 * fall,
        s * 0.06,
        s * 0.05 + s * 0.1 * fall,
      );
      legs[tag].knee.rotation.set(
        0.1 + 0.36 * lift + (tag === "L" ? 0.14 * slam : 0.08 * windup) + 0.26 * buckle - 0.08 * fall,
        0,
        0,
      );
      legs[tag].foot.rotation.set(-0.04 + 0.12 * g - 0.14 * lift + 0.42 * fall, 0, -s * 0.04);
    }
  };

  const clips = bakeCharacterClips(root, core, animated, pose, {
    Idle: 2.6,
    Walk: 1.28,
    Attack: 1.18,
    Hit: 0.5,
    Death: 1.4,
  });

  return { root, clips, strikeNodeName: "Strike_Tip" };
}
