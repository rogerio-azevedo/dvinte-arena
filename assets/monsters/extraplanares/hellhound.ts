// Cão Infernal (hellhound) — Medium 1x1 stylized KayKit-inspired low-poly miniature.
// Lean volcanic obsidian-black quadruped hound with discrete magma-ember seams along shoulders,
// ribcage, throat, and dorsal spines; articulated jaws with fiery Bite (Attack) and cone Breath
// Weapon (Dragon_Breath via Spell_Origin) matching the executable SRD sheet (hellhound-breath).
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

export function buildHellhound(): BakedModelResult {
  const hideBlack = mat("Pelagem obsidiana", 0x1d181c, { roughness: 0.88, metalness: 0.08 });
  const hideCharcoal = mat("Couro carvão", 0x30272c, { roughness: 0.84, metalness: 0.08 });
  const hideAsh = mat("Ventre cinza-fuligem", 0x45383d, { roughness: 0.88 });
  const ironSpine = mat("Espinho ferro-escuro", 0x2a2328, { roughness: 0.56, metalness: 0.32 });
  const clawMat = mat("Garra basalto", 0x181316, { roughness: 0.45, metalness: 0.25 });
  const emberDim = glowMat("Brasa discreta", 0xc94214, 0x9c2808, 0.72);
  const emberHot = glowMat("Brasa viva", 0xff7b1f, 0xe8480c, 1.15);
  const emberCore = glowMat("Olho e goela ígnea", 0xffc845, 0xff6e14, 1.35);
  const fangMat = mat("Presa escura-marfim", 0xdfd0b4, { roughness: 0.55 });
  const gumMat = glowMat("Interior da boca", 0x8f2414, 0x6b1408, 0.55);

  const root = new T.Group();
  root.name = "Root";

  // Quadruped pelvic/torso pivot
  const core = grp(root, "Hellhound_Core", [0, 0.52, -0.02]);
  const chest = grp(core, "Hellhound_Chest", [0, 0.04, 0.14]);
  const neck = grp(chest, "Hellhound_Neck", [0, 0.11, 0.22]);
  const head = grp(neck, "Hellhound_Head", [0, 0.13, 0.15]);
  const jaw = grp(head, "Hellhound_Jaw", [0, -0.052, 0.06]);
  const tail0 = grp(core, "Hellhound_Tail_0", [0, 0.06, -0.34]);
  const tail1 = grp(tail0, "Hellhound_Tail_1", [0, 0.05, -0.22]);

  // === ATHLETIC QUADRUPED HINDQUARTERS & LEAN WAIST ===
  loft(
    core,
    "Tronco_Traseiro",
    [
      { center: [0, 0.02, -0.34], rx: 0.125, ry: 0.125, flatBottom: 0.88 },
      { center: [0, 0.03, -0.18], rx: 0.165, ry: 0.165, flatBottom: 0.85, ridge: 0.02 },
      { center: [0, 0.01, -0.02], rx: 0.14, ry: 0.14, flatBottom: 0.78 },
      { center: [0, 0.03, 0.12], rx: 0.165, ry: 0.165, flatBottom: 0.84 },
    ],
    hideBlack,
    10,
    "z",
  );
  ell(core, "Ventre_Fuligem", [0, -0.075, -0.06], [0.115, 0.07, 0.22], hideAsh, 8);

  // Subtle molten-coal seam streaks along lower flank ribs (discrete, not overpowering)
  for (const s of [-1, 1]) {
    for (let r = 0; r < 3; r++) {
      const rz = -0.06 + r * 0.085;
      tube(
        core,
        `Fissura_Brasa_${s}_${r}`,
        [
          [s * 0.135, 0.07, rz],
          [s * 0.148, 0.015, rz + 0.02],
          [s * 0.125, -0.045, rz + 0.045],
        ],
        [0.014, 0.018, 0.008],
        emberDim,
        4,
        5,
      );
    }
  }

  // === DEEP MUSCULAR CHEST, VULCANIC SHOULDER PLATES & DORSAL SPINES ===
  loft(
    chest,
    "Peito_CaoInfernal",
    [
      { center: [0, -0.01, -0.04], rx: 0.165, ry: 0.17, flatBottom: 0.82 },
      { center: [0, 0.02, 0.1], rx: 0.205, ry: 0.215, flatBottom: 0.86, ridge: 0.035 },
      { center: [0, 0.05, 0.23], rx: 0.165, ry: 0.175, flatBottom: 0.86 },
      { center: [0, 0.08, 0.3], rx: 0.11, ry: 0.11 },
    ],
    hideBlack,
    10,
    "z",
  );
  // Subtle fiery sternum glow nestled in the dark volcanic chest fur
  ell(chest, "Garganta_Brasa", [0, -0.02, 0.235], [0.095, 0.11, 0.085], emberDim, 8);
  ell(chest, "Nucleo_Peito", [0, -0.03, 0.27], [0.048, 0.062, 0.048], emberHot, 7);

  // Angular volcanic shoulder ridges (gives a sharp hellish silhouette distinct from soft wolves)
  for (const s of [-1, 1]) {
    plate(
      chest,
      `Crista_Ombro_${s}`,
      [
        [-0.04, 0.05],
        [0.05, 0.08],
        [0.08, -0.02],
        [0.01, -0.11],
        [-0.06, -0.04],
      ],
      0.036,
      hideCharcoal,
      [s * 0.185, 0.08, 0.11],
      [0.12, s * 0.35, -s * 0.26],
      0.006,
    );
    tube(
      chest,
      `Fenda_Ombro_${s}`,
      [
        [s * 0.175, 0.11, 0.14],
        [s * 0.195, 0.05, 0.1],
        [s * 0.175, -0.01, 0.06],
      ],
      [0.013, 0.016, 0.009],
      emberHot,
      4,
      5,
    );
  }

  // Swept black-iron dorsal spines along spine & neck base (distinct canine-demon silhouette)
  for (let i = 0; i < 6; i++) {
    const z = 0.2 - i * 0.095;
    const h = 0.13 - i * 0.012;
    const targetParent = i < 3 ? chest : core;
    const localZ = i < 3 ? z : z + 0.14;
    const baseY = i < 3 ? 0.185 : 0.155;
    tube(
      targetParent,
      `Espinho_Dorsal_${i}`,
      [
        [0, baseY, localZ],
        [0, baseY + h * 0.6, localZ - 0.055],
        [0, baseY + h, localZ - 0.125],
      ],
      [0.032, 0.02, 0.006],
      i % 2 === 0 ? ironSpine : hideCharcoal,
      4,
      5,
    );
    if (i < 4) {
      ell(
        targetParent,
        `Brasa_Base_Espinho_${i}`,
        [0, baseY + 0.012, localZ - 0.01],
        [0.02, 0.016, 0.024],
        emberDim,
        6,
      );
    }
  }

  // === MUSCULAR NECK, SHARP HOUND SKULL, SWEPT EARS & FIERY JAWS ===
  loft(
    neck,
    "Pescoco_Cao",
    [
      { center: [0, -0.04, -0.04], rx: 0.135, ry: 0.14 },
      { center: [0, 0.06, 0.05], rx: 0.118, ry: 0.125 },
      { center: [0, 0.14, 0.14], rx: 0.105, ry: 0.11 },
    ],
    hideCharcoal,
    9,
    "z",
  );
  // Subtle ember collar vents along throat
  ell(neck, "Brasa_Garganta", [0, 0.015, 0.09], [0.068, 0.048, 0.072], emberHot, 7);

  // Sharp angular hound cranium & long tapered muzzle
  ell(head, "Cranio_Cao", [0, 0.035, 0.01], [0.132, 0.122, 0.145], hideBlack, 10);
  // Pronounced heavy demonic brow ridges
  for (const s of [-1, 1]) {
    plate(
      head,
      `Sobrancelha_${s}`,
      [
        [-0.045, 0.02],
        [0.05, 0.032],
        [0.06, -0.014],
        [-0.04, -0.018],
      ],
      0.024,
      hideCharcoal,
      [s * 0.072, 0.088, 0.092],
      [0.18, s * 0.28, -s * 0.3],
      0.004,
    );
    // Glowing fiery eyes
    ell(head, `Olho_${s}`, [s * 0.075, 0.052, 0.115], [0.025, 0.02, 0.022], emberCore, 7);
    // Tall swept pointed infernal ears with small ember notch at base
    tube(
      head,
      `Orelha_${s}`,
      [
        [s * 0.088, 0.095, -0.025],
        [s * 0.13, 0.215, -0.095],
        [s * 0.145, 0.285, -0.175],
      ],
      [0.045, 0.028, 0.008],
      hideBlack,
      5,
      5,
      0.6,
    );
    // Short swept obsidian cheek horns (distinct from regular wolf)
    tube(
      head,
      `Chifre_Face_${s}`,
      [
        [s * 0.105, 0.02, -0.01],
        [s * 0.15, 0.035, -0.085],
        [s * 0.145, 0.065, -0.145],
      ],
      [0.025, 0.016, 0.005],
      ironSpine,
      4,
      5,
    );
  }

  // Tapered upper snout & nostrils with warm ember breath glow inside muzzle
  loft(
    head,
    "Focinho_Sup",
    [
      { center: [0, 0.018, 0.09], rx: 0.098, ry: 0.076, flatBottom: 0.55 },
      { center: [0, 0.014, 0.205], rx: 0.074, ry: 0.056, flatBottom: 0.45 },
      { center: [0, 0.012, 0.29], rx: 0.048, ry: 0.042, flatBottom: 0.55 },
    ],
    hideCharcoal,
    8,
    "z",
  );
  ell(head, "Trufa_Cao", [0, 0.024, 0.305], [0.034, 0.026, 0.024], clawMat, 7);
  ell(head, "Palato_Fogo", [0, -0.022, 0.175], [0.058, 0.022, 0.09], gumMat, 7);
  // Upper canine fangs
  for (const s of [-1, 1]) {
    cone(head, `Presa_Sup_${s}`, [s * 0.048, -0.042, 0.245], 0.015, 0.056, fangMat, 5, [
      Math.PI,
      0,
      0,
    ]);
    cone(head, `Dente_Sup_${s}`, [s * 0.058, -0.034, 0.18], 0.012, 0.034, fangMat, 5, [
      Math.PI,
      0,
      0,
    ]);
  }

  // Articulated lower jaw with lower fangs
  loft(
    jaw,
    "Mandibula_Inf",
    [
      { center: [0, -0.01, 0.0], rx: 0.082, ry: 0.042, flatTop: 0.5 },
      { center: [0, -0.012, 0.11], rx: 0.062, ry: 0.034, flatTop: 0.45 },
      { center: [0, -0.008, 0.205], rx: 0.042, ry: 0.026, flatTop: 0.5 },
    ],
    hideBlack,
    8,
    "z",
  );
  ell(jaw, "Lingua_Brasa", [0, 0.008, 0.11], [0.038, 0.016, 0.075], emberHot, 6);
  for (const s of [-1, 1]) {
    cone(jaw, `Presa_Inf_${s}`, [s * 0.04, 0.022, 0.17], 0.013, 0.044, fangMat, 5, [0.1, 0, 0]);
  }

  // Exact bite contact tip and breath weapon emission socket inside jaws
  const strikeTip = grp(head, "Strike_Tip", [0, -0.03, 0.31]);
  const spellOrigin = grp(head, "Spell_Origin", [0, -0.025, 0.285]);

  // === ARTICULATED WHIP-LIKE EMBER-TIPPED TAIL ===
  tube(
    tail0,
    "Cauda_Base",
    [
      [0, 0, 0],
      [0, 0.035, -0.11],
      [0, 0.055, -0.22],
    ],
    [0.055, 0.042, 0.032],
    hideBlack,
    6,
    6,
  );
  tube(
    tail1,
    "Cauda_Ponta",
    [
      [0, 0, 0],
      [0, 0.06, -0.12],
      [0, 0.14, -0.21],
    ],
    [0.032, 0.024, 0.01],
    hideCharcoal,
    6,
    6,
  );
  // Subtle blazing ember tip tuft
  cone(tail1, "Ponta_Brasa_Cauda", [0, 0.155, -0.22], 0.028, 0.075, emberHot, 5, [-0.95, 0, 0]);

  // === FOUR ARTICULATED DIGITIGRADE LEGS WITH EMBER CLAW ACCENTS ===
  type LegRig = { hip: T.Group; knee: T.Group; paw: T.Group };
  const frontLegs: Record<"L" | "R", LegRig> = {} as never;
  const backLegs: Record<"L" | "R", LegRig> = {} as never;

  for (const s of [-1, 1]) {
    const tag = s === -1 ? "R" : "L";

    // Front leg (attached to chest)
    const fHip = grp(chest, `Hellhound_FrontHip_${tag}`, [s * 0.175, -0.04, 0.13]);
    const fKnee = grp(fHip, `Hellhound_FrontKnee_${tag}`, [0, -0.22, -0.03]);
    const fPaw = grp(fKnee, `Hellhound_Paw_F${tag}`, [0, -0.24, 0.045]);

    rod(fHip, `Braco_D_${tag}`, [0, 0.04, 0], [0, -0.22, -0.03], 0.068, 0.052, hideBlack, 8);
    ell(fHip, `Ombro_D_${tag}`, [0, 0.03, 0], [0.075, 0.085, 0.078], hideCharcoal, 8);
    rod(fKnee, `Canela_D_${tag}`, [0, 0, 0], [0, -0.23, 0.04], 0.046, 0.034, hideCharcoal, 7);
    ell(fKnee, `Articulacao_D_${tag}`, [0, 0, 0], [0.044, 0.042, 0.044], emberDim, 6);
    ell(fPaw, `Pata_F${tag}`, [0, -0.015, 0.028], [0.052, 0.032, 0.072], hideBlack, 8);
    for (let c = -1; c <= 1; c++) {
      cone(fPaw, `Garra_F${tag}_${c}`, [c * 0.022, -0.024, 0.095], 0.01, 0.042, clawMat, 4, [
        Math.PI / 2.2,
        0,
        0,
      ]);
    }
    frontLegs[tag] = { hip: fHip, knee: fKnee, paw: fPaw };

    // Rear leg (attached to core)
    const bHip = grp(core, `Hellhound_BackHip_${tag}`, [s * 0.165, -0.02, -0.24]);
    const bKnee = grp(bHip, `Hellhound_BackKnee_${tag}`, [0, -0.22, -0.075]);
    const bPaw = grp(bKnee, `Hellhound_Paw_B${tag}`, [0, -0.245, 0.055]);

    rod(bHip, `Coxa_T_${tag}`, [0, 0.04, 0.01], [0, -0.22, -0.075], 0.082, 0.054, hideBlack, 8);
    ell(bHip, `Anca_T_${tag}`, [0, 0.03, 0], [0.085, 0.095, 0.105], hideCharcoal, 8);
    rod(bKnee, `Jarrete_T_${tag}`, [0, 0, 0], [0, -0.235, 0.05], 0.048, 0.034, hideCharcoal, 7);
    ell(bKnee, `Articulacao_T_${tag}`, [0, 0, 0], [0.044, 0.04, 0.044], emberDim, 6);
    ell(bPaw, `Pata_B${tag}`, [0, -0.015, 0.025], [0.05, 0.032, 0.07], hideBlack, 8);
    for (let c = -1; c <= 1; c++) {
      cone(bPaw, `Garra_B${tag}_${c}`, [c * 0.02, -0.024, 0.09], 0.01, 0.04, clawMat, 4, [
        Math.PI / 2.2,
        0,
        0,
      ]);
    }
    backLegs[tag] = { hip: bHip, knee: bKnee, paw: bPaw };
  }

  const animated: T.Object3D[] = [
    core,
    chest,
    neck,
    head,
    jaw,
    tail0,
    tail1,
    frontLegs.L.hip,
    frontLegs.L.knee,
    frontLegs.L.paw,
    frontLegs.R.hip,
    frontLegs.R.knee,
    frontLegs.R.paw,
    backLegs.L.hip,
    backLegs.L.knee,
    backLegs.L.paw,
    backLegs.R.hip,
    backLegs.R.knee,
    backLegs.R.paw,
  ];

  // Keep references explicit for lint/clarity
  void strikeTip;
  void spellOrigin;

  const baseCoreY = 0.52;
  const pose = (clip: string, u: number) => {
    core.position.set(0, baseCoreY, -0.02);
    core.rotation.set(0, 0, 0);
    chest.rotation.set(0, 0, 0);
    neck.rotation.set(-0.18, 0, 0);
    head.rotation.set(0.2, 0, 0);
    jaw.rotation.set(0.14, 0, 0);
    tail0.rotation.set(0.24, 0, 0);
    tail1.rotation.set(0.26, 0, 0);

    for (const t of ["L", "R"] as const) {
      frontLegs[t].hip.rotation.set(0.06, 0, 0);
      frontLegs[t].knee.rotation.set(-0.08, 0, 0);
      frontLegs[t].paw.rotation.set(0.02, 0, 0);
      backLegs[t].hip.rotation.set(0.08, 0, 0);
      backLegs[t].knee.rotation.set(-0.1, 0, 0);
      backLegs[t].paw.rotation.set(0.02, 0, 0);
    }

    if (clip === "Idle") {
      const th = u * TAU;
      const b = Math.sin(th);
      core.position.y += b * 0.012;
      chest.rotation.x = b * 0.035;
      neck.rotation.x += -b * 0.04;
      head.rotation.x += b * 0.03;
      head.rotation.y = Math.sin(th * 0.5) * 0.06;
      jaw.rotation.x = 0.14 + (0.5 + 0.5 * Math.sin(th)) * 0.12;
      tail0.rotation.y = Math.sin(th) * 0.18;
      tail1.rotation.y = Math.sin(th - 0.8) * 0.25;
      return;
    }

    if (clip === "Walk") {
      const th = u * TAU;
      // Athletic diagonal quadruped trot: FL+BR in phase, FR+BL out of phase
      core.position.y += Math.abs(Math.sin(th)) * 0.036;
      core.rotation.x = Math.sin(th * 2) * 0.05;
      core.rotation.z = Math.sin(th) * 0.045;
      chest.rotation.y = Math.sin(th) * 0.08;
      neck.rotation.x = -0.14 + Math.cos(th * 2) * 0.06;
      head.rotation.x = 0.18 - Math.cos(th * 2) * 0.05;
      jaw.rotation.x = 0.2 + Math.abs(Math.sin(th)) * 0.08;
      tail0.rotation.y = Math.sin(th) * 0.28;
      tail1.rotation.y = Math.sin(th - 0.7) * 0.34;

      const setQuadLeg = (rig: LegRig, phase: number, isFront: boolean) => {
        const s = Math.sin(phase);
        const lift = Math.max(0, Math.cos(phase));
        rig.hip.rotation.x = (isFront ? -0.46 : -0.42) * s + (isFront ? 0.08 : 0.12);
        rig.knee.rotation.x = (isFront ? 0.45 : -0.35) * lift + (isFront ? -0.1 : -0.06);
        rig.paw.rotation.x = -0.25 * lift;
      };
      setQuadLeg(frontLegs.L, th, true);
      setQuadLeg(backLegs.R, th + 0.22, false);
      setQuadLeg(frontLegs.R, th + Math.PI, true);
      setQuadLeg(backLegs.L, th + Math.PI + 0.22, false);
      return;
    }

    if (clip === "Attack") {
      // Coil back -> explosive forward fiery bite lunge peaking at u = 0.45 -> clean return
      const coil = env(u, [
        [0, 0],
        [0.2, 1],
        [0.36, 0],
        [1, 0],
      ]);
      const lunge = env(u, [
        [0, 0],
        [0.22, 0],
        [0.45, 1],
        [0.58, 0.72],
        [0.82, 0.14],
        [1, 0],
      ]);
      const biteOpen = env(u, [
        [0, 0],
        [0.18, 0.45],
        [0.37, 1],
        [0.45, 0.08],
        [0.62, 0.2],
        [1, 0],
      ]);

      core.position.z += -0.15 * coil + 0.48 * lunge;
      core.position.y += -0.06 * coil + 0.05 * lunge;
      core.rotation.x = 0.22 * coil - 0.08 * lunge;
      chest.rotation.x = -0.14 * coil + 0.16 * lunge;
      neck.rotation.x = -0.18 - 0.3 * coil + 0.62 * lunge;
      head.rotation.x = 0.2 + 0.18 * coil - 0.26 * lunge;
      jaw.rotation.x = 0.14 + 0.72 * biteOpen;
      tail0.rotation.x = 0.24 - 0.35 * coil + 0.4 * lunge;
      tail1.rotation.x = 0.26 + 0.3 * lunge;

      for (const t of ["L", "R"] as const) {
        const asym = t === "L" ? 0.08 : -0.08;
        frontLegs[t].hip.rotation.x = 0.06 + 0.48 * coil - 0.58 * lunge + asym * lunge;
        frontLegs[t].knee.rotation.x = -0.08 - 0.65 * coil + 0.22 * lunge;
        backLegs[t].hip.rotation.x = 0.08 - 0.52 * coil + 0.62 * lunge;
        backLegs[t].knee.rotation.x = -0.1 + 0.55 * coil - 0.25 * lunge;
      }
      return;
    }

    if (clip === "Dragon_Breath") {
      // Inhale & rear back (0..0.33), release cone of fire at u = 0.33 (480 ms on 1.45 s clip),
      // sustain fiery exhalation (0.33..0.76), then close jaws cleanly (0.76..1.00)
      const inhale = env(u, [
        [0, 0],
        [0.24, 1],
        [0.33, 0.15],
        [0.42, 0],
        [1, 0],
      ]);
      const exhale = env(u, [
        [0, 0],
        [0.28, 0],
        [0.36, 1],
        [0.74, 0.92],
        [0.92, 0.12],
        [1, 0],
      ]);
      const tremble = exhale * Math.sin(u * TAU * 8) * 0.03;

      core.position.z += -0.12 * inhale + 0.12 * exhale;
      core.position.y += -0.03 * inhale - 0.04 * exhale;
      core.rotation.x = -0.18 * inhale + 0.08 * exhale;
      chest.rotation.x = -0.16 * inhale + 0.14 * exhale;
      neck.rotation.x = -0.18 - 0.36 * inhale + 0.32 * exhale + tremble;
      head.rotation.x = 0.2 - 0.2 * inhale - 0.14 * exhale - tremble;
      head.rotation.y = exhale * Math.sin(u * TAU * 3) * 0.12;
      jaw.rotation.x = 0.14 + 0.22 * inhale + 0.68 * exhale;
      tail0.rotation.x = 0.24 + 0.3 * exhale;
      tail1.rotation.y = exhale * Math.sin(u * TAU * 4) * 0.22;

      for (const t of ["L", "R"] as const) {
        const s = t === "L" ? 1 : -1;
        frontLegs[t].hip.rotation.z = s * 0.14 * exhale;
        frontLegs[t].hip.rotation.x = 0.06 - 0.18 * inhale - 0.24 * exhale;
        frontLegs[t].knee.rotation.x = -0.08 + 0.12 * exhale;
        backLegs[t].hip.rotation.x = 0.08 + 0.22 * exhale;
      }
      return;
    }

    if (clip === "Hit") {
      const k = env(u, [
        [0, 0],
        [0.24, 1],
        [0.58, 0.42],
        [1, 0],
      ]);
      core.position.z -= 0.13 * k;
      core.position.y -= 0.05 * k;
      core.rotation.x = -0.22 * k;
      core.rotation.z = 0.16 * k;
      neck.rotation.x = -0.18 - 0.28 * k;
      head.rotation.y = -0.35 * k;
      jaw.rotation.x = 0.14 + 0.42 * k;
      tail0.rotation.x = 0.24 - 0.45 * k;
      return;
    }

    if (clip === "Death") {
      const p1 = smooth01(u / 0.42);
      const p2 = smooth01((u - 0.35) / 0.65);
      // Stagger down then roll onto flank flush with the floor
      core.position.y = baseCoreY - 0.14 * p1 - 0.24 * p2;
      core.position.z = -0.02 - 0.08 * p1 - 0.04 * p2;
      core.rotation.z = 1.38 * p2;
      core.rotation.x = 0.14 * p1 - 0.1 * p2;
      chest.rotation.x = 0.12 * p2;
      neck.rotation.x = -0.18 + 0.26 * p2;
      neck.rotation.y = -0.22 * p2;
      head.rotation.x = 0.2 + 0.18 * p2;
      jaw.rotation.x = 0.14 + 0.32 * p2;
      tail0.rotation.x = 0.24 - 0.4 * p2;
      tail1.rotation.z = 0.2 * p2;
      for (const t of ["L", "R"] as const) {
        const s = t === "L" ? 1 : -1;
        frontLegs[t].hip.rotation.x = 0.06 + 0.55 * p2;
        frontLegs[t].hip.rotation.z = -s * 0.22 * p2;
        frontLegs[t].knee.rotation.x = -0.08 - 0.55 * p2;
        backLegs[t].hip.rotation.x = 0.08 + 0.5 * p2;
        backLegs[t].knee.rotation.x = -0.1 - 0.48 * p2;
      }
    }
  };

  const clips = bakeCharacterClips(
    root,
    core,
    animated,
    pose,
    {
      Idle: 1.8,
      Walk: 0.72,
      Attack: 0.92,
      Dragon_Breath: 1.45,
      Hit: 0.52,
      Death: 1.15,
    },
    32,
  );

  return {
    root,
    clips,
    strikeNodeName: "Strike_Tip",
    breathSocketName: "Spell_Origin",
  };
}
