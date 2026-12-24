// Barghest (barghest / greater-barghest) — Medium 1x1 stylized KayKit-inspired low-poly miniature
// (automatically scales to Large 2x2 for greater-barghest via manifest.ts).
// Supernatural blue-gray goblinoid-lupine fiend with a thick spiky frost-slate mane, broad hunched
// predatory shoulders, heavy underslung tusked jaw, notched swept goblinoid ears, and clawed
// grasping forelimbs — visually unmistakable from Wolf, Dire Wolf, Worg, and Hellhound.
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

export function buildBarghest(): BakedModelResult {
  const hideSlate = mat("Couro azul-acinzentado", 0x4b6078, { roughness: 0.86 });
  const hideDeep = mat("Couro ardósia escuro", 0x2c3b4f, { roughness: 0.88 });
  const hideBelly = mat("Ventre cinza-gelo", 0x798ea3, { roughness: 0.86 });
  const maneDark = mat("Juba azul-noturno", 0x223045, { roughness: 0.9 });
  const maneMid = mat("Juba aço-azulado", 0x3f5875, { roughness: 0.88 });
  const maneTip = mat("Ponta juba prateada", 0x9ab2c9, { roughness: 0.84 });
  const earInner = mat("Orelha interior", 0x42354a, { roughness: 0.88 });
  const tuskMat = mat("Presas osso-marfim", 0xede0c2, { roughness: 0.52 });
  const clawMat = mat("Garras ardósia", 0x1a202b, { roughness: 0.44, metalness: 0.16 });
  const gumMat = mat("Boca escura", 0x5c2638, { roughness: 0.72 });
  const eyeSocket = mat("Órbita profunda", 0x161f2b, { roughness: 0.94 });
  const eyeGlow = glowMat("Olho sobrenatural", 0xd8f558, 0x99cc18, 1.2);

  const root = new T.Group();
  root.name = "Root";

  // Broad, slightly low-slung goblin-lupine torso
  const core = grp(root, "Barghest_Core", [0, 0.54, -0.03]);
  const chest = grp(core, "Barghest_Chest", [0, 0.06, 0.14]);
  const neck = grp(chest, "Barghest_Neck", [0, 0.12, 0.21]);
  const head = grp(neck, "Barghest_Head", [0, 0.09, 0.14]);
  const jaw = grp(head, "Barghest_Jaw", [0, -0.065, 0.045]);
  const tail0 = grp(core, "Barghest_Tail_0", [0, 0.04, -0.34]);
  const tail1 = grp(tail0, "Barghest_Tail_1", [0, 0.01, -0.2]);

  // === MUSCULAR HAUNCHES & SLOPED PREDATOR SPINE ===
  loft(
    core,
    "Tronco_Traseiro",
    [
      { center: [0, 0.01, -0.34], rx: 0.15, ry: 0.14, flatBottom: 0.86 },
      { center: [0, 0.03, -0.16], rx: 0.19, ry: 0.175, flatBottom: 0.84 },
      { center: [0, 0.02, 0.0], rx: 0.165, ry: 0.155, flatBottom: 0.8 },
      { center: [0, 0.05, 0.14], rx: 0.195, ry: 0.185, flatBottom: 0.84 },
    ],
    hideSlate,
    10,
    "z",
  );
  ell(core, "Ventre_Barghest", [0, -0.08, -0.05], [0.135, 0.075, 0.22], hideBelly, 8);

  // === BROAD HUNCHED SHOULDERS & THICK SUPERNATURAL LAYERED MANE ===
  loft(
    chest,
    "Peito_Barghest",
    [
      { center: [0, 0.0, -0.04], rx: 0.195, ry: 0.19, flatBottom: 0.84 },
      { center: [0, 0.05, 0.1], rx: 0.255, ry: 0.245, flatBottom: 0.84, ridge: 0.055 },
      { center: [0, 0.08, 0.23], rx: 0.215, ry: 0.205, flatBottom: 0.84 },
      { center: [0, 0.1, 0.3], rx: 0.14, ry: 0.135 },
    ],
    hideSlate,
    10,
    "z",
  );
  ell(chest, "Peito_Claro", [0, -0.02, 0.245], [0.145, 0.14, 0.11], hideBelly, 8);
  ell(chest, "Corcova_Juba", [0, 0.21, 0.08], [0.24, 0.145, 0.22], maneDark, 9);

  // Sweeping shaggy mane crest + lateral ruff spikes framing the broad shoulders (distinct from smooth wolves)
  for (let i = 0; i < 6; i++) {
    const z = 0.23 - i * 0.095;
    const h = 0.22 - i * 0.022;
    const parentNode = i < 4 ? chest : core;
    const localZ = i < 4 ? z : z + 0.14;
    const baseY = i < 4 ? 0.22 - i * 0.012 : 0.17;
    tube(
      parentNode,
      `Crista_Juba_${i}`,
      [
        [0, baseY, localZ],
        [0, baseY + h * 0.55, localZ - 0.07],
        [0, baseY + h, localZ - 0.17],
      ],
      [0.064, 0.044, 0.012],
      i % 2 === 0 ? maneMid : maneDark,
      5,
      5,
      0.7,
    );
  }
  for (const s of [-1, 1]) {
    for (let j = 0; j < 4; j++) {
      const y = 0.18 - j * 0.055;
      const z = 0.22 - j * 0.055;
      tube(
        chest,
        `Tufo_Juba_${s}_${j}`,
        [
          [s * 0.16, y, z],
          [s * 0.28, y + 0.04, z - 0.09],
          [s * 0.33, y + 0.01, z - 0.18],
        ],
        [0.054, 0.036, 0.01],
        j === 0 || j === 2 ? maneTip : maneMid,
        5,
        5,
        0.65,
      );
    }
  }

  // === GOBLINOID-LUPINE HEAD, BROAD UNDERSLUNG TUSKED JAW & NOTCHED EARS ===
  loft(
    neck,
    "Pescoco_Barghest",
    [
      { center: [0, -0.02, -0.04], rx: 0.17, ry: 0.16 },
      { center: [0, 0.05, 0.05], rx: 0.155, ry: 0.148 },
      { center: [0, 0.1, 0.13], rx: 0.135, ry: 0.128 },
    ],
    maneMid,
    9,
    "z",
  );
  // Thick lower mane ruff around throat
  for (let i = -2; i <= 2; i++) {
    tube(
      neck,
      `Gola_Juba_${i}`,
      [
        [i * 0.06, -0.06, 0.04],
        [i * 0.085, -0.14, 0.09],
        [i * 0.09, -0.2, 0.04],
      ],
      [0.042, 0.028, 0.008],
      Math.abs(i) === 1 ? maneTip : maneDark,
      4,
      5,
    );
  }

  // Broad, slightly flattened goblin-hound skull (shorter/wider muzzle than wolf!)
  ell(head, "Cranio_Barghest", [0, 0.045, 0.015], [0.168, 0.142, 0.155], hideSlate, 10);
  // Heavy snarling goblinoid brow & cheek crests
  for (const s of [-1, 1]) {
    plate(
      head,
      `Arcada_Brow_${s}`,
      [
        [-0.06, 0.022],
        [0.06, 0.038],
        [0.072, -0.015],
        [-0.052, -0.024],
      ],
      0.03,
      hideDeep,
      [s * 0.082, 0.105, 0.102],
      [0.14, s * 0.25, -s * 0.34],
      0.005,
    );
    ell(head, `Orbita_${s}`, [s * 0.082, 0.062, 0.125], [0.038, 0.026, 0.022], eyeSocket, 7);
    ell(head, `Olho_${s}`, [s * 0.084, 0.062, 0.138], [0.024, 0.019, 0.018], eyeGlow, 7);

    // Wide flared goblin-fiend ears (swept sideways-back, instantly distinct from upright wolf ears!)
    plate(
      head,
      `Orelha_Ext_${s}`,
      [
        [0, 0.042],
        [s * 0.15, 0.078],
        [s * 0.27, 0.042],
        [s * 0.21, -0.012],
        [s * 0.24, -0.032],
        [s * 0.09, -0.048],
        [0, -0.035],
      ],
      0.024,
      hideDeep,
      [s * 0.12, 0.095, -0.02],
      [0.15, -s * 0.46, s * 0.24],
      0.004,
    );
    ell(head, `Orelha_Int_${s}`, [s * 0.17, 0.095, -0.005], [0.052, 0.024, 0.014], earInner, 6, [
      0,
      -s * 0.46,
      s * 0.24,
    ]);
    // Swept silver cheek whiskers/mane tufts
    tube(
      head,
      `Juba_Face_${s}`,
      [
        [s * 0.135, 0.0, 0.01],
        [s * 0.21, -0.03, -0.06],
        [s * 0.23, -0.07, -0.14],
      ],
      [0.038, 0.026, 0.008],
      maneTip,
      4,
      5,
    );
  }

  // Heavy boxy blunt snout (wider & more ferocious than wolf/hellhound)
  loft(
    head,
    "Focinho_Sup",
    [
      { center: [0, 0.02, 0.09], rx: 0.128, ry: 0.082, flatBottom: 0.5 },
      { center: [0, 0.015, 0.185], rx: 0.106, ry: 0.066, flatBottom: 0.45 },
      { center: [0, 0.012, 0.255], rx: 0.078, ry: 0.052, flatBottom: 0.5 },
    ],
    hideDeep,
    8,
    "z",
  );
  ell(head, "Focinho_Nariz", [0, 0.03, 0.268], [0.046, 0.032, 0.028], clawMat, 7);
  ell(head, "Palato_Barghest", [0, -0.026, 0.155], [0.082, 0.022, 0.082], gumMat, 7);
  for (const s of [-1, 1]) {
    cone(head, `Presa_Sup_${s}`, [s * 0.068, -0.048, 0.215], 0.018, 0.062, tuskMat, 5, [
      Math.PI,
      0,
      0,
    ]);
    cone(head, `Molar_Sup_${s}`, [s * 0.078, -0.038, 0.15], 0.014, 0.038, tuskMat, 5, [
      Math.PI,
      0,
      0,
    ]);
  }

  // Heavy underslung jaw with prominent upward-curving lower tusks (signature Barghest trait!)
  loft(
    jaw,
    "Mandibula_Pesada",
    [
      { center: [0, -0.016, 0.0], rx: 0.118, ry: 0.056, flatTop: 0.48 },
      { center: [0, -0.018, 0.105], rx: 0.102, ry: 0.052, flatTop: 0.45 },
      { center: [0, -0.008, 0.205], rx: 0.078, ry: 0.042, flatTop: 0.5 },
    ],
    hideSlate,
    8,
    "z",
  );
  ell(jaw, "Queixo_Barbela", [0, -0.042, 0.16], [0.066, 0.03, 0.068], maneDark, 7);
  for (const s of [-1, 1]) {
    // Prominent outward-angled lower tusks visible even with mouth nearly closed
    tube(
      jaw,
      `Presa_Tusk_${s}`,
      [
        [s * 0.066, 0.01, 0.175],
        [s * 0.086, 0.055, 0.205],
        [s * 0.082, 0.102, 0.215],
      ],
      [0.02, 0.015, 0.004],
      tuskMat,
      4,
      5,
    );
    cone(jaw, `Incisivo_Inf_${s}`, [s * 0.028, 0.024, 0.195], 0.012, 0.036, tuskMat, 4);
  }

  const strikeTip = grp(head, "Strike_Tip", [0, -0.035, 0.28]);
  void strikeTip;

  // === MUSCULAR TUFTED TAIL ===
  tube(
    tail0,
    "Cauda_Base",
    [
      [0, 0, 0],
      [0, -0.02, -0.1],
      [0, -0.01, -0.2],
    ],
    [0.068, 0.056, 0.046],
    hideDeep,
    6,
    6,
  );
  tube(
    tail1,
    "Cauda_Tufo",
    [
      [0, 0, 0],
      [0, 0.03, -0.11],
      [0, 0.08, -0.2],
    ],
    [0.048, 0.062, 0.016],
    maneMid,
    6,
    6,
  );

  // === POWERFUL FORELIMBS (GRASPING CLAWED PAWS) & HIND LEGS ===
  type LegRig = { hip: T.Group; knee: T.Group; paw: T.Group };
  const frontLegs: Record<"L" | "R", LegRig> = {} as never;
  const backLegs: Record<"L" | "R", LegRig> = {} as never;

  for (const s of [-1, 1]) {
    const tag = s === -1 ? "R" : "L";

    // Front limbs: thicker shoulders & longer grasping goblinoid-lupine claws
    const fHip = grp(chest, `Barghest_FrontHip_${tag}`, [s * 0.205, -0.03, 0.12]);
    const fKnee = grp(fHip, `Barghest_FrontKnee_${tag}`, [0, -0.23, -0.02]);
    const fPaw = grp(fKnee, `Barghest_Paw_F${tag}`, [0, -0.255, 0.045]);

    ell(fHip, `Ombro_F${tag}`, [0, 0.04, 0], [0.095, 0.108, 0.098], maneDark, 8);
    rod(fHip, `Braco_F${tag}`, [0, 0.03, 0], [0, -0.23, -0.02], 0.082, 0.064, hideSlate, 8);
    rod(fKnee, `Antebraco_F${tag}`, [0, 0, 0], [0, -0.245, 0.04], 0.058, 0.045, hideDeep, 7);
    ell(fPaw, `Pata_F${tag}`, [0, -0.015, 0.032], [0.066, 0.036, 0.082], hideDeep, 8);
    // 4 elongated hooked claws (3 forward + 1 inner dewclaw hint)
    for (let c = -1; c <= 1; c++) {
      tube(
        fPaw,
        `Garra_F${tag}_${c}`,
        [
          [c * 0.032, -0.014, 0.088],
          [c * 0.036, -0.018, 0.135],
          [c * 0.034, -0.036, 0.158],
        ],
        [0.014, 0.01, 0.003],
        clawMat,
        4,
        4,
      );
    }
    frontLegs[tag] = { hip: fHip, knee: fKnee, paw: fPaw };

    // Rear limbs: heavy haunches for pounce lunge
    const bHip = grp(core, `Barghest_BackHip_${tag}`, [s * 0.185, -0.02, -0.23]);
    const bKnee = grp(bHip, `Barghest_BackKnee_${tag}`, [0, -0.23, -0.08]);
    const bPaw = grp(bKnee, `Barghest_Paw_B${tag}`, [0, -0.25, 0.06]);

    ell(bHip, `Anca_B${tag}`, [0, 0.035, 0], [0.098, 0.11, 0.12], hideDeep, 8);
    rod(bHip, `Coxa_B${tag}`, [0, 0.04, 0.01], [0, -0.23, -0.08], 0.092, 0.06, hideSlate, 8);
    rod(bKnee, `Canela_B${tag}`, [0, 0, 0], [0, -0.24, 0.055], 0.054, 0.038, hideDeep, 7);
    ell(bPaw, `Pata_B${tag}`, [0, -0.015, 0.026], [0.058, 0.034, 0.076], hideDeep, 8);
    for (let c = -1; c <= 1; c++) {
      cone(bPaw, `Garra_B${tag}_${c}`, [c * 0.024, -0.022, 0.098], 0.012, 0.046, clawMat, 4, [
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

  const baseCoreY = 0.54;
  const pose = (clip: string, u: number) => {
    core.position.set(0, baseCoreY, -0.03);
    core.rotation.set(0.05, 0, 0);
    chest.rotation.set(-0.04, 0, 0);
    neck.rotation.set(-0.1, 0, 0);
    head.rotation.set(0.14, 0, 0);
    jaw.rotation.set(0.1, 0, 0);
    tail0.rotation.set(0.16, 0, 0);
    tail1.rotation.set(0.24, 0, 0);

    for (const t of ["L", "R"] as const) {
      frontLegs[t].hip.rotation.set(0.05, 0, 0);
      frontLegs[t].knee.rotation.set(-0.08, 0, 0);
      frontLegs[t].paw.rotation.set(0.02, 0, 0);
      backLegs[t].hip.rotation.set(0.06, 0, 0);
      backLegs[t].knee.rotation.set(-0.1, 0, 0);
      backLegs[t].paw.rotation.set(0.02, 0, 0);
    }

    if (clip === "Idle") {
      const th = u * TAU;
      const b = Math.sin(th);
      core.position.y += b * 0.015;
      chest.rotation.x = -0.04 + b * 0.045;
      neck.rotation.x = -0.1 - b * 0.035;
      head.rotation.y = Math.sin(th) * 0.08;
      head.rotation.z = Math.sin(th) * 0.04;
      jaw.rotation.x = 0.1 + (0.5 + 0.5 * Math.sin(th)) * 0.14;
      tail0.rotation.y = Math.sin(th) * 0.22;
      tail1.rotation.y = Math.sin(th - 0.9) * 0.28;
      return;
    }

    if (clip === "Walk") {
      const th = u * TAU;
      // Heavy prowling predatory stalk
      core.position.y += Math.abs(Math.sin(th)) * 0.032 - 0.02;
      core.rotation.x = 0.07 + Math.sin(th * 2) * 0.045;
      core.rotation.z = Math.sin(th) * 0.06;
      chest.rotation.y = Math.sin(th) * 0.12;
      neck.rotation.x = -0.06 + Math.cos(th * 2) * 0.05;
      head.rotation.x = 0.1 - Math.cos(th * 2) * 0.04;
      jaw.rotation.x = 0.16 + Math.abs(Math.sin(th)) * 0.08;
      tail0.rotation.y = Math.sin(th) * 0.26;
      tail1.rotation.y = Math.sin(th - 0.8) * 0.32;

      const setStalkLeg = (rig: LegRig, phase: number, isFront: boolean) => {
        const s = Math.sin(phase);
        const lift = Math.max(0, Math.cos(phase));
        rig.hip.rotation.x = (isFront ? -0.44 : -0.38) * s + (isFront ? 0.08 : 0.1);
        rig.knee.rotation.x = (isFront ? 0.42 : -0.34) * lift - 0.08;
        rig.paw.rotation.x = -0.22 * lift;
      };
      setStalkLeg(frontLegs.L, th, true);
      setStalkLeg(backLegs.R, th + 0.25, false);
      setStalkLeg(frontLegs.R, th + Math.PI, true);
      setStalkLeg(backLegs.L, th + Math.PI + 0.25, false);
      return;
    }

    if (clip === "Attack") {
      // Deep predatory crouch -> explosive pounce-bite lunge peaking at u = 0.45 -> clean settle
      const crouch = env(u, [
        [0, 0],
        [0.21, 1],
        [0.36, 0],
        [1, 0],
      ]);
      const pounce = env(u, [
        [0, 0],
        [0.22, 0],
        [0.45, 1],
        [0.57, 0.78],
        [0.83, 0.15],
        [1, 0],
      ]);
      const jawOpen = env(u, [
        [0, 0],
        [0.18, 0.4],
        [0.37, 1],
        [0.45, 0.06],
        [0.64, 0.18],
        [1, 0],
      ]);

      core.position.z += -0.16 * crouch + 0.45 * pounce;
      core.position.y += -0.09 * crouch + 0.07 * pounce;
      core.rotation.x = 0.05 + 0.28 * crouch - 0.12 * pounce;
      chest.rotation.x = -0.04 - 0.16 * crouch + 0.2 * pounce;
      neck.rotation.x = -0.1 - 0.26 * crouch + 0.52 * pounce;
      head.rotation.x = 0.14 + 0.16 * crouch - 0.22 * pounce;
      jaw.rotation.x = 0.1 + 0.78 * jawOpen;
      tail0.rotation.x = 0.16 - 0.3 * crouch + 0.38 * pounce;
      tail1.rotation.x = 0.24 + 0.28 * pounce;

      for (const t of ["L", "R"] as const) {
        const s = t === "L" ? 1 : -1;
        frontLegs[t].hip.rotation.x = 0.05 + 0.56 * crouch - 0.66 * pounce;
        frontLegs[t].hip.rotation.z = s * 0.18 * pounce;
        frontLegs[t].knee.rotation.x = -0.08 - 0.72 * crouch + 0.26 * pounce;
        backLegs[t].hip.rotation.x = 0.06 - 0.58 * crouch + 0.68 * pounce;
        backLegs[t].knee.rotation.x = -0.1 + 0.62 * crouch - 0.28 * pounce;
      }
      return;
    }

    if (clip === "Hit") {
      const k = env(u, [
        [0, 0],
        [0.24, 1],
        [0.58, 0.4],
        [1, 0],
      ]);
      core.position.z -= 0.14 * k;
      core.position.y -= 0.06 * k;
      core.rotation.x = 0.05 - 0.24 * k;
      core.rotation.z = -0.16 * k;
      neck.rotation.x = -0.1 - 0.26 * k;
      head.rotation.y = 0.34 * k;
      jaw.rotation.x = 0.1 + 0.44 * k;
      return;
    }

    if (clip === "Death") {
      const p1 = smooth01(u / 0.4);
      const p2 = smooth01((u - 0.34) / 0.66);
      // Stagger and collapse low onto flank with head rolled flat (wide ears clear)
      core.position.y = baseCoreY - 0.14 * p1 - 0.32 * p2;
      core.position.z = -0.03 - 0.08 * p1 - 0.04 * p2;
      core.rotation.z = -1.48 * p2;
      core.rotation.x = 0.05 + 0.12 * p1 - 0.08 * p2;
      chest.rotation.x = -0.04 + 0.08 * p2;
      neck.rotation.set(-0.1 + 0.22 * p2, 0.28 * p2, 0.42 * p2);
      head.rotation.set(0.14 + 0.1 * p2, 0.22 * p2, 0.48 * p2);
      jaw.rotation.x = 0.1 + 0.34 * p2;
      tail0.rotation.x = 0.16 - 0.36 * p2;
      for (const t of ["L", "R"] as const) {
        const s = t === "L" ? 1 : -1;
        frontLegs[t].hip.rotation.x = 0.05 + 0.62 * p2;
        frontLegs[t].hip.rotation.z = -s * 0.16 * p2;
        frontLegs[t].knee.rotation.x = -0.08 - 0.58 * p2;
        backLegs[t].hip.rotation.x = 0.06 + 0.56 * p2;
        backLegs[t].hip.rotation.z = -s * 0.12 * p2;
        backLegs[t].knee.rotation.x = -0.1 - 0.5 * p2;
      }
    }
  };

  const clips = bakeCharacterClips(
    root,
    core,
    animated,
    pose,
    {
      Idle: 1.9,
      Walk: 0.78,
      Attack: 0.96,
      Hit: 0.54,
      Death: 1.18,
    },
    32,
  );

  return {
    root,
    clips,
    strikeNodeName: "Strike_Tip",
  };
}
