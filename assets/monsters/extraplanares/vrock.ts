// Vrock (vrock) — Large 2x2 stylized KayKit-inspired low-poly miniature.
// Towering abyssal vulture-demon with hunched plum-charcoal feathered torso, ragged bone-ash neck
// ruff, bald crimson-ash vulture head with hooked articulated beak, massive 2-segment articulated
// feathered wings, long muscular clawed abyssal arms, and digitigrade raptor talons.
// Visual bounding/wingbeat movement in Walk (`embeddedFlight: true`) and heavy claw slash in Attack
// matching SRD `claw` (2d6, reach 10 ft.) without introducing flight rules or fake spore effects.
import * as T from "three";
import {
  TAU,
  bakeCharacterClips,
  cone,
  ell,
  env,
  glowMat,
  grp,
  loft,
  mat,
  plate,
  rod,
  smooth01,
  tube,
  type BakedModelResult,
} from "./lib";

export function buildVrock(): BakedModelResult {
  const skinVulture = mat("Pele abutre carmim-cinza", 0x874544, { roughness: 0.84 });
  const skinDark = mat("Pele abutre sombreada", 0x5c2c30, { roughness: 0.88 });
  const torsoPlum = mat("Plumagem corpo ameixa", 0x35293d, { roughness: 0.88 });
  const featherDark = mat("Pena primária carvão", 0x241d2b, { roughness: 0.86 });
  const featherMid = mat("Pena cobertura ardósia", 0x4b3b54, { roughness: 0.86 });
  const featherRuff = mat("Colar plumas cinza-osso", 0x998c7c, { roughness: 0.86 });
  const featherTip = mat("Ponta pena cinza-claro", 0x6f6170, { roughness: 0.84 });
  const beakHorn = mat("Bico osso-escuro", 0xd6c6a5, { roughness: 0.56, metalness: 0.08 });
  const beakTip = mat("Ponta bico obsidiana", 0x2a2228, { roughness: 0.48, metalness: 0.14 });
  const legScale = mat("Escama tarso cinza", 0x5e4d4d, { roughness: 0.8 });
  const talonMat = mat("Garras abissais", 0x1a151c, { roughness: 0.42, metalness: 0.22 });
  const eyeSocket = mat("Órbita profunda", 0x211419, { roughness: 0.94 });
  const eyeGlow = glowMat("Olho enxofre", 0xffc736, 0xe88a12, 1.25);

  const root = new T.Group();
  root.name = "Root";

  // Imposing Large 2x2 hunched vulture-demon rig
  const core = grp(root, "Vrock_Core", [0, 0.9, -0.02]);
  const chest = grp(core, "Vrock_Chest", [0, 0.26, 0.04]);
  const neck = grp(chest, "Vrock_Neck", [0, 0.52, 0.16]);
  const head = grp(neck, "Vrock_Head", [0, 0.22, 0.16]);
  const jaw = grp(head, "Vrock_Jaw", [0, -0.055, 0.11]);
  const tailFan = grp(core, "Vrock_TailFan", [0, 0.04, -0.3]);

  // === MUSCULAR ABYSSAL PELVIS & SHORT RAGGED TAIL FEATHERS ===
  loft(
    core,
    "Quadril_Vrock",
    [
      { center: [0, -0.08, -0.02], rx: 0.28, ry: 0.23 },
      { center: [0, 0.1, 0.0], rx: 0.34, ry: 0.27 },
      { center: [0, 0.26, 0.03], rx: 0.3, ry: 0.24 },
    ],
    torsoPlum,
    10,
  );
  // Ragged layered dark tail-feather fan
  for (let i = -2; i <= 2; i++) {
    plate(
      tailFan,
      `Pena_Cauda_${i}`,
      [
        [-0.06, 0.04],
        [0.06, 0.04],
        [0.072, -0.32],
        [0, -0.44],
        [-0.072, -0.32],
      ],
      0.022,
      i % 2 === 0 ? featherDark : featherMid,
      [i * 0.075, -0.02, -0.04 - Math.abs(i) * 0.02],
      [-1.02, i * 0.18, 0],
      0.005,
    );
  }

  // === HUNCHED BARREL-RIBBED DEMON TORSO & BRISTLY VULTURE NECK RUFF ===
  loft(
    chest,
    "Torso_Vrock",
    [
      { center: [0, -0.02, 0], rx: 0.3, ry: 0.24 },
      { center: [0, 0.2, 0.04], rx: 0.4, ry: 0.32, ridge: 0.05 },
      { center: [0, 0.44, 0.06], rx: 0.42, ry: 0.33, ridge: 0.08 },
      { center: [0, 0.58, 0.08], rx: 0.27, ry: 0.22 },
    ],
    torsoPlum,
    12,
  );
  // Gaunt scarred crimson-ash chest sternum & rib ridges for unmistakable demonic menace
  ell(chest, "Peito_Abissal", [0, 0.28, 0.26], [0.24, 0.22, 0.14], skinDark, 9);
  for (let r = 0; r < 3; r++) {
    const ry = 0.16 + r * 0.11;
    for (const s of [-1, 1]) {
      tube(
        chest,
        `Costela_${s}_${r}`,
        [
          [s * 0.05, ry, 0.33],
          [s * 0.2, ry + 0.02, 0.29],
          [s * 0.32, ry + 0.04, 0.16],
        ],
        [0.032, 0.028, 0.02],
        skinVulture,
        5,
        5,
      );
    }
  }
  // Ragged ring of bristly ash-bone vulture collar feathers framing the bald neck!
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    const x = Math.cos(a) * 0.29;
    const z = Math.sin(a) * 0.24 + 0.08;
    const backLift = z < 0.05 ? 0.12 : 0;
    tube(
      chest,
      `Pluma_Colar_${i}`,
      [
        [x * 0.72, 0.5, z * 0.75],
        [x * 1.15, 0.55 + backLift, z * 1.08],
        [x * 1.38, 0.45 + backLift * 0.6, z * 1.28],
      ],
      [0.068, 0.048, 0.012],
      i % 2 === 0 ? featherRuff : featherMid,
      5,
      5,
      0.65,
    );
  }

  // === SINEWY BALD VULTURE NECK, WRINKLED HEAD & HOOKED RAPTOR BEAK ===
  loft(
    neck,
    "Pescoco_Abutre",
    [
      { center: [0, -0.05, -0.06], rx: 0.14, ry: 0.14 },
      { center: [0, 0.09, 0.06], rx: 0.112, ry: 0.115 },
      { center: [0, 0.22, 0.15], rx: 0.102, ry: 0.105 },
    ],
    skinVulture,
    9,
    "z",
  );
  // Subtle cervical ridge folds on bald vulture neck
  for (let i = 0; i < 3; i++) {
    ell(
      neck,
      `Dobra_Pescoco_${i}`,
      [0, 0.02 + i * 0.075, -0.01 + i * 0.065],
      [0.125 - i * 0.008, 0.032, 0.055],
      skinDark,
      7,
    );
  }

  // Bald angular vulture cranium with fierce brow ridge and scraggly crest plumes
  ell(head, "Cranio_Vrock", [0, 0.045, 0.0], [0.15, 0.142, 0.175], skinVulture, 10);
  ell(head, "Nuca_Vrock", [0, 0.06, -0.11], [0.125, 0.11, 0.11], skinDark, 8);
  for (let i = -1; i <= 1; i++) {
    tube(
      head,
      `Crista_Pena_${i}`,
      [
        [i * 0.048, 0.15, -0.03],
        [i * 0.072, 0.22, -0.13],
        [i * 0.09, 0.2, -0.24],
      ],
      [0.03, 0.02, 0.006],
      featherDark,
      4,
      5,
    );
  }
  for (const s of [-1, 1]) {
    plate(
      head,
      `Arcada_Olho_${s}`,
      [
        [-0.05, 0.02],
        [0.055, 0.035],
        [0.065, -0.015],
        [-0.045, -0.02],
      ],
      0.028,
      skinDark,
      [s * 0.095, 0.095, 0.09],
      [0.16, s * 0.35, -s * 0.3],
      0.005,
    );
    ell(head, `Orbita_${s}`, [s * 0.095, 0.058, 0.115], [0.036, 0.025, 0.024], eyeSocket, 7);
    ell(head, `Olho_${s}`, [s * 0.098, 0.058, 0.13], [0.024, 0.018, 0.016], eyeGlow, 7);
  }

  // Heavy hooked abyssal vulture beak (upper curved raptor beak + articulated lower mandible)
  tube(
    head,
    "Bico_Superior",
    [
      [0, 0.025, 0.11],
      [0, 0.02, 0.25],
      [0, -0.02, 0.34],
      [0, -0.095, 0.365],
    ],
    [0.088, 0.068, 0.044, 0.01],
    beakHorn,
    8,
    6,
    0.82,
  );
  cone(head, "Ponta_Bico", [0, -0.1, 0.366], 0.026, 0.072, beakTip, 5, [Math.PI + 0.12, 0, 0]);
  // Lower jaw mandible
  tube(
    jaw,
    "Bico_Inferior",
    [
      [0, 0.0, 0.0],
      [0, -0.018, 0.12],
      [0, -0.014, 0.215],
    ],
    [0.064, 0.046, 0.014],
    beakTip,
    6,
    5,
    0.72,
  );

  // === MASSIVE ARTICULATED 2-SEGMENT FEATHERED VULTURE WINGS ===
  const wings: Record<"L" | "R", { inner: T.Group; outer: T.Group }> = {} as never;
  for (const s of [-1, 1]) {
    const tag = s === -1 ? "R" : "L";
    const inner = grp(chest, `Vrock_WingInner_${tag}`, [s * 0.22, 0.44, -0.18]);
    const outer = grp(inner, `Vrock_WingOuter_${tag}`, [s * 0.62, 0.26, -0.1]);

    // Powerful bony wing spar & dark plum coverts
    rod(inner, `Osso_Asa_Int_${tag}`, [0, 0, 0], [s * 0.62, 0.26, -0.1], 0.082, 0.058, skinDark, 8);
    ell(inner, `Cobertura_Asa_${tag}`, [s * 0.3, 0.13, -0.05], [0.34, 0.12, 0.09], featherMid, 8, [
      0,
      s * 0.16,
      s * 0.4,
    ]);
    // 5 broad secondary flight feathers along inner wing
    for (let j = 0; j < 5; j++) {
      const f = j / 4;
      const fx = s * (0.1 + f * 0.48);
      const fy = 0.04 + f * 0.2;
      const fz = -0.02 - f * 0.07;
      plate(
        inner,
        `Pena_Sec_${tag}_${j}`,
        [
          [-0.078, 0.06],
          [0.078, 0.06],
          [0.088, -0.44 - f * 0.12],
          [0, -0.58 - f * 0.14],
          [-0.088, -0.44 - f * 0.12],
        ],
        0.024,
        j % 2 === 0 ? featherMid : featherDark,
        [fx, fy, fz],
        [-0.2, s * 0.16, s * (0.12 + f * 0.18)],
        0.005,
      );
    }

    // Wing-thumb claw spur at outer wrist joint (demonic detail!)
    cone(outer, `Garra_Asa_${tag}`, [s * 0.04, 0.08, 0.06], 0.026, 0.12, talonMat, 5, [
      0.85,
      0,
      -s * 0.35,
    ]);
    rod(outer, `Osso_Asa_Ext_${tag}`, [0, 0, 0], [s * 0.72, 0.1, -0.05], 0.056, 0.022, skinDark, 7);
    // 6 massive splayed vulture primary pinions
    for (let j = 0; j < 6; j++) {
      const f = j / 5;
      const len = 0.62 + f * 0.34;
      const px = s * (0.06 + f * 0.6);
      const py = 0.02 + f * 0.085;
      const pz = -0.01 - f * 0.04;
      plate(
        outer,
        `Pena_Prim_${tag}_${j}`,
        [
          [-0.068, 0.05],
          [0.068, 0.05],
          [0.074, -len * 0.68],
          [0, -len],
          [-0.074, -len * 0.68],
        ],
        0.022,
        j === 5 ? featherTip : j % 2 === 0 ? featherDark : featherMid,
        [px, py, pz],
        [-0.15, s * 0.12, s * (0.28 + f * 0.85)],
        0.005,
      );
    }
    wings[tag] = { inner, outer };
  }

  // === LONG MUSCULAR CLAWED ABYSSAL ARMS (SRD `claw`, 2d6, reach 10 ft.) ===
  type ArmRig = { shoulder: T.Group; elbow: T.Group; hand: T.Group };
  const arms: Record<"L" | "R", ArmRig> = {} as never;

  for (const s of [-1, 1]) {
    const tag = s === -1 ? "R" : "L";
    const shoulder = grp(chest, `Vrock_Shoulder_${tag}`, [s * 0.42, 0.44, 0.06]);
    const elbow = grp(shoulder, `Vrock_Elbow_${tag}`, [s * 0.12, -0.4, 0.06]);
    const hand = grp(elbow, `Vrock_Hand_${tag}`, [s * 0.04, -0.4, 0.12]);

    ell(shoulder, `Ombro_Vrock_${tag}`, [0, 0.02, 0], [0.145, 0.145, 0.14], featherDark, 8);
    rod(shoulder, `Braco_Vrock_${tag}`, [0, -0.02, 0], [s * 0.12, -0.4, 0.06], 0.102, 0.08, torsoPlum, 8);
    rod(elbow, `Antebraco_Vrock_${tag}`, [0, 0, 0], [s * 0.04, -0.39, 0.11], 0.084, 0.068, skinDark, 8);
    // Feathered wrist cuff
    ell(elbow, `Plumas_Pulso_${tag}`, [s * 0.03, -0.22, 0.05], [0.095, 0.11, 0.095], featherMid, 7);
    // Powerful clawed abyssal hand with 3 oversized curved obsidian talons
    ell(hand, `Palma_Vrock_${tag}`, [0, -0.03, 0.04], [0.095, 0.085, 0.1], skinVulture, 8);
    for (let c = -1; c <= 1; c++) {
      tube(
        hand,
        `Garra_Mao_${tag}_${c}`,
        [
          [c * 0.052, -0.04, 0.1],
          [c * 0.06, -0.075, 0.22],
          [c * 0.055, -0.155, 0.285],
        ],
        [0.028, 0.02, 0.005],
        talonMat,
        5,
        5,
      );
    }
    arms[tag] = { shoulder, elbow, hand };
  }
  // Exact claw contact tip on the primary slashing right claw
  const strikeTip = grp(arms.R.hand, "Strike_Tip", [0, -0.14, 0.29]);
  void strikeTip;

  // === DIGITIGRADE RAPTOR LEGS & TALONED FEET ===
  type LegRig = { hip: T.Group; knee: T.Group; ankle: T.Group; foot: T.Group };
  const legs: Record<"L" | "R", LegRig> = {} as never;

  for (const s of [-1, 1]) {
    const tag = s === -1 ? "R" : "L";
    const hip = grp(core, `Vrock_Hip_${tag}`, [s * 0.24, -0.04, -0.02]);
    const knee = grp(hip, `Vrock_Knee_${tag}`, [0, -0.34, 0.14]);
    const ankle = grp(knee, `Vrock_Ankle_${tag}`, [0, -0.32, -0.14]);
    const foot = grp(ankle, `Vrock_Foot_${tag}`, [0, -0.22, 0.06]);

    ell(hip, `Coxa_Plumas_${tag}`, [0, -0.08, 0.02], [0.16, 0.2, 0.16], featherDark, 8);
    rod(hip, `Coxa_${tag}`, [0, 0.02, 0], [0, -0.34, 0.14], 0.13, 0.095, torsoPlum, 8);
    rod(knee, `Canela_${tag}`, [0, 0, 0], [0, -0.32, -0.14], 0.082, 0.062, legScale, 8);
    rod(ankle, `Tarso_${tag}`, [0, 0, 0], [0, -0.22, 0.06], 0.06, 0.052, legScale, 7);
    ell(foot, `Pe_Base_${tag}`, [0, -0.015, 0.02], [0.085, 0.042, 0.095], legScale, 8);
    // 3 forward curved raptor talons + 1 rear gripping hallux
    for (let c = -1; c <= 1; c++) {
      tube(
        foot,
        `Dedo_Pe_${tag}_${c}`,
        [
          [c * 0.045, -0.015, 0.075],
          [c * 0.068, -0.02, 0.185],
          [c * 0.072, -0.045, 0.24],
        ],
        [0.028, 0.02, 0.006],
        talonMat,
        4,
        5,
      );
    }
    tube(
      foot,
      `Esporao_Pe_${tag}`,
      [
        [0, -0.015, -0.06],
        [0, -0.025, -0.155],
        [0, -0.045, -0.195],
      ],
      [0.025, 0.018, 0.005],
      talonMat,
      4,
      5,
    );
    legs[tag] = { hip, knee, ankle, foot };
  }

  const animated: T.Object3D[] = [
    core,
    chest,
    neck,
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

  const baseCoreY = 0.9;
  const pose = (clip: string, u: number) => {
    core.position.set(0, baseCoreY, -0.02);
    core.rotation.set(0.08, 0, 0);
    chest.rotation.set(0.16, 0, 0);
    neck.rotation.set(0.1, 0, 0);
    head.rotation.set(-0.2, 0, 0);
    jaw.rotation.set(0.12, 0, 0);
    tailFan.rotation.set(0.1, 0, 0);

    // Imposing high-shouldered swept-back demonic vulture wings in Idle (clean 2x2 footprint!)
    wings.L.inner.rotation.set(-0.18, -0.78, 0.26);
    wings.L.outer.rotation.set(0.12, -0.68, -0.58);
    wings.R.inner.rotation.set(-0.18, 0.78, -0.26);
    wings.R.outer.rotation.set(0.12, 0.68, 0.58);

    // Predatory hunched clawed arms held ready
    arms.R.shoulder.rotation.set(-0.48, 0.15, -0.22);
    arms.R.elbow.rotation.set(-0.72, 0, 0);
    arms.R.hand.rotation.set(0.18, 0, 0);

    arms.L.shoulder.rotation.set(-0.42, -0.15, 0.22);
    arms.L.elbow.rotation.set(-0.68, 0, 0);
    arms.L.hand.rotation.set(0.18, 0, 0);

    for (const t of ["L", "R"] as const) {
      const s = t === "L" ? 1 : -1;
      legs[t].hip.rotation.set(-0.08, s * 0.08, s * 0.04);
      legs[t].knee.rotation.set(0.06, 0, 0);
      legs[t].ankle.rotation.set(-0.04, 0, 0);
      legs[t].foot.rotation.set(0.02, 0, 0);
    }

    if (clip === "Idle") {
      const th = u * TAU;
      const b = Math.sin(th);
      core.position.y += b * 0.024;
      chest.rotation.x += b * 0.045;
      neck.rotation.x += -b * 0.05;
      head.rotation.y = Math.sin(th) * 0.12;
      jaw.rotation.x = 0.12 + (0.5 + 0.5 * Math.sin(th)) * 0.16;
      wings.L.inner.rotation.z += b * 0.09;
      wings.L.outer.rotation.z -= b * 0.12;
      wings.R.inner.rotation.z -= b * 0.09;
      wings.R.outer.rotation.z += b * 0.12;
      arms.R.shoulder.rotation.x += b * 0.06;
      arms.L.shoulder.rotation.x -= b * 0.06;
      return;
    }

    if (clip === "Walk") {
      // Visual low swoop & rhythmic wingbeat cycle (`embeddedFlight: true`):
      // starts and ends cleanly grounded at u=0 and u=1 (zero drift, smooth zero-slope ends)
      const th = u * TAU;
      const lift = 0.5 * (1 - Math.cos(th)); // 0 at u=0,1; 1 at u=0.5
      const beat = Math.sin(th * 2); // two strong flaps over the bound cycle
      const beatLag = Math.sin(th * 2 - 0.65);

      core.position.y += lift * 0.52;
      core.rotation.x = 0.08 + lift * 0.24;
      chest.rotation.x = 0.16 + lift * 0.14;
      neck.rotation.x = 0.1 - lift * 0.18;
      head.rotation.x = -0.2 - lift * 0.12;
      tailFan.rotation.x = 0.1 + lift * 0.28;

      // Full sweeping vulture wingbeats! Unfurl wide on takeoff & beat deeply
      wings.L.inner.rotation.set(-0.18 + lift * 0.22, -0.78 + lift * 0.62, 0.26 + beat * 0.54 * lift + 0.18 * lift);
      wings.L.outer.rotation.set(0.12, -0.68 + lift * 0.58, -0.58 + beatLag * 0.52 * lift + 0.46 * lift);
      wings.R.inner.rotation.set(-0.18 + lift * 0.22, 0.78 - lift * 0.62, -0.26 - beat * 0.54 * lift - 0.18 * lift);
      wings.R.outer.rotation.set(0.12, 0.68 - lift * 0.58, 0.58 - beatLag * 0.52 * lift - 0.46 * lift);

      // Talons tuck during swoop and extend cleanly for landing
      for (const t of ["L", "R"] as const) {
        const s = t === "L" ? 1 : -1;
        legs[t].hip.rotation.set(-0.08 + 0.42 * lift, s * 0.08, s * 0.06);
        legs[t].knee.rotation.set(0.06 - 0.45 * lift, 0, 0);
        legs[t].ankle.rotation.set(-0.04 + 0.35 * lift, 0, 0);
        legs[t].foot.rotation.set(0.02 + 0.38 * lift, 0, 0);
      }
      arms.R.shoulder.rotation.x = -0.48 - 0.22 * lift;
      arms.L.shoulder.rotation.x = -0.42 - 0.22 * lift;
      return;
    }

    if (clip === "Attack") {
      // Rear up with flaring wings -> explosive double-claw forward rend peaking at u = 0.45 -> recover
      const wind = env(u, [
        [0, 0],
        [0.22, 1],
        [0.36, 0],
        [1, 0],
      ]);
      const rend = env(u, [
        [0, 0],
        [0.24, 0],
        [0.45, 1],
        [0.57, 0.74],
        [0.83, 0.15],
        [1, 0],
      ]);

      core.position.z += -0.14 * wind + 0.28 * rend;
      core.position.y += 0.06 * wind - 0.05 * rend;
      core.rotation.x = 0.08 - 0.18 * wind + 0.26 * rend;
      chest.rotation.y = -0.34 * wind + 0.44 * rend;
      chest.rotation.x = 0.16 - 0.2 * wind + 0.22 * rend;
      neck.rotation.x = 0.1 - 0.22 * wind + 0.26 * rend;
      head.rotation.x = -0.2 - 0.14 * wind + 0.1 * rend;
      jaw.rotation.x = 0.12 + 0.56 * wind + 0.32 * rend;

      // Wings unfurl dramatically during windup and thrust on strike
      wings.L.inner.rotation.set(-0.18, -0.78 + 0.56 * wind + 0.32 * rend, 0.26 + 0.38 * wind - 0.22 * rend);
      wings.L.outer.rotation.set(0.12, -0.68 + 0.52 * wind + 0.24 * rend, -0.58 + 0.52 * wind);
      wings.R.inner.rotation.set(-0.18, 0.78 - 0.56 * wind - 0.32 * rend, -0.26 - 0.38 * wind + 0.22 * rend);
      wings.R.outer.rotation.set(0.12, 0.68 - 0.52 * wind - 0.24 * rend, 0.58 - 0.52 * wind);

      // Right claw slashes wide & straight forward to peak reach at u = 0.45
      arms.R.shoulder.rotation.set(
        -0.48 - 1.2 * wind - 0.98 * rend,
        0.15 - 0.42 * wind + 0.36 * rend,
        -0.22 - 0.65 * wind + 0.3 * rend,
      );
      arms.R.elbow.rotation.set(-0.72 - 0.35 * wind + 0.68 * rend, 0, 0);
      arms.R.hand.rotation.set(0.18 + 0.22 * rend, 0, 0);

      // Left claw joins in sweeping off-beat rend
      arms.L.shoulder.rotation.set(
        -0.42 - 0.72 * wind - 0.65 * rend,
        -0.15 + 0.3 * wind - 0.25 * rend,
        0.22 + 0.48 * wind - 0.22 * rend,
      );
      arms.L.elbow.rotation.set(-0.68 + 0.48 * rend, 0, 0);

      legs.L.hip.rotation.x = -0.08 - 0.2 * rend;
      legs.R.hip.rotation.x = -0.08 + 0.22 * rend;
      return;
    }

    if (clip === "Hit") {
      const k = env(u, [
        [0, 0],
        [0.24, 1],
        [0.58, 0.42],
        [1, 0],
      ]);
      core.position.z -= 0.16 * k;
      core.position.y -= 0.06 * k;
      chest.rotation.x = 0.16 - 0.36 * k;
      chest.rotation.z = -0.14 * k;
      neck.rotation.x = 0.1 - 0.32 * k;
      head.rotation.y = 0.34 * k;
      jaw.rotation.x = 0.12 + 0.45 * k;
      wings.L.inner.rotation.z = 0.26 + 0.38 * k;
      wings.R.inner.rotation.z = -0.26 - 0.38 * k;
      return;
    }

    if (clip === "Death") {
      const p1 = smooth01(u / 0.4);
      const p2 = smooth01((u - 0.32) / 0.68);
      // Collapse flat onto back with wings splayed horizontally and neck/arms lowered to ground
      core.position.y = baseCoreY - 0.34 * p1 - 0.46 * p2;
      core.position.z = -0.02 - 0.14 * p1 - 0.14 * p2;
      core.rotation.x = 0.08 + 0.24 * p1 - 1.88 * p2;
      core.rotation.z = 0.16 * p2;
      chest.rotation.x = 0.16 - 0.24 * p2;
      neck.rotation.set(0.1 - 0.35 * p2, 0.38 * p2, 0.25 * p2);
      head.rotation.set(-0.2 + 0.12 * p2, 0.28 * p2, 0.25 * p2);
      jaw.rotation.x = 0.12 + 0.38 * p2;

      // Spread wings flat outward in the floor plane when lying supine
      wings.L.inner.rotation.set(-0.18 + 0.14 * p2, -0.78 + 0.72 * p2, 0.26 - 0.36 * p2);
      wings.L.outer.rotation.set(0.12 - 0.12 * p2, -0.68 + 0.68 * p2, -0.58 + 0.54 * p2);
      wings.R.inner.rotation.set(-0.18 + 0.14 * p2, 0.78 - 0.72 * p2, -0.26 + 0.36 * p2);
      wings.R.outer.rotation.set(0.12 - 0.12 * p2, 0.68 - 0.68 * p2, 0.58 - 0.54 * p2);

      arms.R.shoulder.rotation.set(-0.48 + 0.92 * p2, 0.15, -0.22 - 0.92 * p2);
      arms.R.elbow.rotation.set(-0.72 + 0.68 * p2, 0, 0);
      arms.L.shoulder.rotation.set(-0.42 + 0.88 * p2, -0.15, 0.22 + 0.92 * p2);
      arms.L.elbow.rotation.set(-0.68 + 0.64 * p2, 0, 0);

      for (const t of ["L", "R"] as const) {
        const s = t === "L" ? 1 : -1;
        legs[t].hip.rotation.set(-0.08 + 0.26 * p2, s * 0.08, s * (0.04 + 0.16 * p2));
        legs[t].knee.rotation.set(0.06 + 0.18 * p1 - 0.22 * p2, 0, 0);
        legs[t].ankle.rotation.set(-0.04 + 0.12 * p2, 0, 0);
        legs[t].foot.rotation.set(0.02 + 0.42 * p2, 0, 0);
      }
    }
  };

  const clips = bakeCharacterClips(
    root,
    core,
    animated,
    pose,
    {
      Idle: 2.0,
      Walk: 1.0,
      Attack: 1.04,
      Hit: 0.58,
      Death: 1.28,
    },
    32,
  );

  return {
    root,
    clips,
    strikeNodeName: "Strike_Tip",
  };
}
