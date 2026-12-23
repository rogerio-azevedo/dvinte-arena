// Ettercap das Teias (ettercap) — Medium 1x1 stylized KayKit-inspired low-poly miniature.
// Hunched bipedal arachnid aberration with rear spider abdomen, 6 amber eyes,
// articulated chelicerae fangs (primary Bite attack), and gnarled clawed arms.
// Distinct from both Aranha Gigante (8-legged Medium) and Predadora (8-legged Large).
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
  rod,
  smooth01,
  tube,
  type BakedModelResult,
} from "./lib";

export function buildEttercap(): BakedModelResult {
  const hide = mat("Quitina ametista", 0x523e61, { roughness: 0.78, metalness: 0.08 });
  const hideDark = mat("Carapaça crepúsculo", 0x31243d, { roughness: 0.74, metalness: 0.12 });
  const belly = mat("Ventre pálido", 0x91819c, { roughness: 0.86 });
  const stripe = mat("Faixa quitinosa", 0x775e8a, { roughness: 0.78 });
  const clawMat = mat("Garra obsidiana", 0x221b2b, { roughness: 0.62, metalness: 0.16 });
  const fang = mat("Presa marfim", 0xe8deb6, { roughness: 0.65 });
  const fangTip = mat("Ponta escura", 0x3b3544, { roughness: 0.58 });
  const bristle = mat("Cerda sombria", 0x271e30, { roughness: 0.9 });
  const eyeGlow = glowMat("Olhos aracnídeos", 0xffcb3b, 0xf28b1d, 1.2);
  const eyeRing = mat("Anel ocular", 0x1e1526, { roughness: 0.88 });

  const root = new T.Group();
  root.name = "Root";

  // Hunched bipedal pelvis with rear protruding spider abdomen
  const core = grp(root, "Ettercap_Core", [0, 0.59, -0.02]);
  const abdomen = grp(core, "Ettercap_Abdomen", [0, 0.04, -0.14]);
  const chest = grp(core, "Ettercap_Chest", [0, 0.12, 0.05]);
  const head = grp(chest, "Ettercap_Head", [0, 0.34, 0.18]);
  const chelL = grp(head, "Chelicera_L", [0.068, -0.042, 0.115]);
  const chelR = grp(head, "Chelicera_R", [-0.068, -0.042, 0.115]);

  // === PELVIS & REAR SPIDER ABDOMEN (UNMISTAKABLE ETTERCAP SILHOUETTE) ===
  ell(core, "Pelve_Aracnidea", [0, 0.02, 0], [0.165, 0.125, 0.155], hideDark, 10);

  // Bulbous segmented spider sac projecting back-up from the lower spine (compact 1x1 depth)
  loft(
    abdomen,
    "Saco_Abdominal",
    [
      { center: [0, 0.03, 0.02], rx: 0.11, ry: 0.1 },
      { center: [0, 0.11, -0.09], rx: 0.215, ry: 0.195, flatBottom: 0.82 },
      { center: [0, 0.18, -0.21], rx: 0.24, ry: 0.21, flatBottom: 0.85, ridge: 0.03 },
      { center: [0, 0.15, -0.32], rx: 0.18, ry: 0.16 },
      { center: [0, 0.08, -0.4], rx: 0.08, ry: 0.072 },
    ],
    hide,
    12,
    "z",
  );
  // Armored chevron bands & dorsal spines on the spider abdomen
  for (let i = 0; i < 3; i++) {
    const z = -0.12 - i * 0.088;
    const y = 0.285 - i * 0.015;
    ell(abdomen, `Placa_Abdomen_${i}`, [0, y, z], [0.19 - i * 0.028, 0.072, 0.06], i % 2 ? stripe : hideDark, 9, [0.22, 0, 0]);
    for (const s of [-1, 1]) {
      rod(
        abdomen,
        `Espinho_Abdomen_${i}_${s}`,
        [s * (0.14 - i * 0.02), y + 0.01, z],
        [s * (0.21 - i * 0.02), y + 0.09, z - 0.05],
        0.028,
        0.004,
        clawMat,
        5,
      );
    }
  }
  // Twin blunt rear spinnerets
  for (const s of [-1, 1]) {
    rod(abdomen, `Fiandeira_${s}`, [s * 0.045, 0.075, -0.38], [s * 0.065, 0.045, -0.455], 0.032, 0.012, hideDark, 6);
  }

  // === HUNCHED CHITINOUS TORSO ===
  loft(
    chest,
    "Torso_Corcunda",
    [
      { center: [0, -0.02, -0.01], rx: 0.155, ry: 0.13 },
      { center: [0, 0.13, 0.03], rx: 0.215, ry: 0.175, ridge: 0.05 },
      { center: [0, 0.28, 0.07], rx: 0.23, ry: 0.185, ridge: 0.07 },
      { center: [0, 0.37, 0.09], rx: 0.15, ry: 0.13 },
    ],
    hide,
    12,
  );
  // Pale gaunt rib-like sternum plates on front
  for (let i = 0; i < 4; i++) {
    const y = 0.06 + i * 0.066;
    ell(chest, `Esterno_${i}`, [0, y, 0.175 + i * 0.014], [0.145 + i * 0.01, 0.03, 0.045], belly, 8, [0.2, 0, 0]);
  }
  // Armored hunchback carapace ridges
  for (let i = 0; i < 3; i++) {
    const y = 0.14 + i * 0.09;
    ell(chest, `Placa_Dorsal_${i}`, [0, y, -0.125 + i * 0.022], [0.185, 0.062, 0.09], hideDark, 9, [-0.28, 0, 0]);
  }
  // Arachnid dorsal shoulder bristles (distinct silhouette flair without adding extra legs)
  for (const s of [-1, 1]) {
    tube(
      chest,
      `Espinho_Ombro_${s}`,
      [
        [s * 0.17, 0.29, -0.03],
        [s * 0.26, 0.39, -0.09],
        [s * 0.29, 0.45, -0.16],
      ],
      [0.038, 0.022, 0.004],
      clawMat,
      6,
      5,
    );
  }

  // === ARACHNID HEAD, 6 AMBER EYES & ARTICULATED CHELICERAE FANGS ===
  ell(head, "Cranio_Ettercap", [0, 0.04, 0.01], [0.155, 0.135, 0.155], hideDark, 12);
  ell(head, "Crista_Testa", [0, 0.125, -0.01], [0.11, 0.065, 0.135], hide, 9, [-0.15, 0, 0]);
  ell(head, "Placa_Facial", [0, 0.01, 0.11], [0.12, 0.085, 0.075], belly, 10);

  // Six glowing amber spider eyes (2 big central + 4 flanking smaller)
  for (const s of [-1, 1]) {
    ell(head, `Anel_Olho_P_${s}`, [s * 0.046, 0.052, 0.15], [0.036, 0.036, 0.022], eyeRing, 8);
    ell(head, `Olho_P_${s}`, [s * 0.046, 0.052, 0.165], [0.025, 0.025, 0.018], eyeGlow, 8);

    ell(head, `Olho_S1_${s}`, [s * 0.098, 0.078, 0.125], [0.019, 0.019, 0.015], eyeGlow, 7);
    ell(head, `Olho_S2_${s}`, [s * 0.112, 0.028, 0.12], [0.016, 0.016, 0.013], eyeGlow, 7);

    // Small lateral sensory pedipalps near cheeks
    tube(
      head,
      `Palpo_${s}`,
      [
        [s * 0.11, -0.03, 0.075],
        [s * 0.155, -0.06, 0.125],
        [s * 0.12, -0.105, 0.165],
      ],
      [0.024, 0.018, 0.006],
      bristle,
      6,
      5,
    );
  }

  // Twin articulated chelicerae + curved ivory/dark-tipped fangs
  for (const [s, node] of [
    [1, chelL],
    [-1, chelR],
  ] as const) {
    const tag = s > 0 ? "L" : "R";
    ell(node, `Base_Quelicera_${tag}`, [0, 0, 0.028], [0.048, 0.052, 0.06], hide, 8);
    tube(
      node,
      `Presa_Ettercap_${tag}`,
      [
        [0, -0.012, 0.068],
        [s * 0.036, -0.055, 0.142],
        [s * 0.018, -0.12, 0.155],
        [-s * 0.032, -0.145, 0.112],
      ],
      [0.026, 0.021, 0.012, 0.002],
      fang,
      8,
      6,
    );
    tube(
      node,
      `Ponta_Presa_${tag}`,
      [
        [s * 0.018, -0.12, 0.155],
        [-s * 0.012, -0.138, 0.132],
        [-s * 0.032, -0.145, 0.112],
      ],
      [0.013, 0.008, 0.002],
      fangTip,
      5,
      5,
    );
  }
  // Strike marker right at the biting jaws/chelicerae tip
  const strikeTip = grp(head, "Strike_Tip", [0, -0.09, 0.27]);
  void strikeTip;

  // === LONG SPINDLY CLAWED ARMS (CLASSIC ETTERCAP HOOKED MITTEN-CLAWS) ===
  const arms: Record<"L" | "R", { shoulder: T.Group; elbow: T.Group; hand: T.Group }> = {} as never;
  for (const s of [-1, 1]) {
    const tag = s === -1 ? "R" : "L";
    const shoulder = grp(chest, `Ettercap_Shoulder_${tag}`, [s * 0.245, 0.275, 0.065]);
    const elbow = grp(shoulder, `Ettercap_Elbow_${tag}`, [0, -0.32, 0]);
    const hand = grp(elbow, `Ettercap_Hand_${tag}`, [0, -0.31, 0]);

    ell(shoulder, `Ombro_Quitina_${tag}`, [0, 0, 0], [0.092, 0.086, 0.092], hideDark, 9);
    loft(
      shoulder,
      `Braco_${tag}`,
      [
        { center: [0, -0.02, 0], rx: 0.072, ry: 0.07 },
        { center: [0, -0.16, 0.008], rx: 0.06, ry: 0.058 },
        { center: [0, -0.31, 0], rx: 0.052, ry: 0.052 },
      ],
      hide,
      9,
    );
    ell(elbow, `Junta_Cotovelo_${tag}`, [0, 0, 0], [0.068, 0.068, 0.068], hideDark, 8);
    rod(elbow, `Espinho_Cotovelo_${tag}`, [0, 0, -0.03], [s * 0.02, 0.055, -0.125], 0.026, 0.004, clawMat, 5);
    loft(
      elbow,
      `Antebraco_${tag}`,
      [
        { center: [0, -0.02, 0], rx: 0.06, ry: 0.058 },
        { center: [0, -0.16, 0.01], rx: 0.052, ry: 0.05 },
        { center: [0, -0.3, 0.006], rx: 0.058, ry: 0.052 },
      ],
      stripe,
      9,
    );

    // Gnarled broad spider-claw hand (2 huge curved sickle claws + opposable thumb)
    ell(hand, `Palma_${tag}`, [0, -0.032, 0.01], [0.062, 0.064, 0.048], hideDark, 8);
    for (const fx of [-0.034, 0.034]) {
      tube(
        hand,
        `Garra_F_${tag}_${fx}`,
        [
          [fx, -0.06, 0.02],
          [fx * 1.15, -0.155, 0.075],
          [fx * 0.95, -0.23, 0.145],
          [fx * 0.65, -0.255, 0.195],
        ],
        [0.025, 0.02, 0.012, 0.003],
        clawMat,
        7,
        6,
      );
    }
    tube(
      hand,
      `Garra_Polegar_${tag}`,
      [
        [-s * 0.048, -0.045, 0.02],
        [-s * 0.09, -0.11, 0.075],
        [-s * 0.06, -0.165, 0.125],
      ],
      [0.022, 0.015, 0.003],
      clawMat,
      6,
      5,
    );

    arms[tag] = { shoulder, elbow, hand };
  }

  // === TWO BIPEDAL DIGITIGRADE SPIDER-HUMANOID LEGS ===
  const legs: Record<"L" | "R", { hip: T.Group; knee: T.Group; ankle: T.Group; foot: T.Group }> = {} as never;
  for (const s of [-1, 1]) {
    const tag = s === -1 ? "R" : "L";
    const hip = grp(core, `Ettercap_Hip_${tag}`, [s * 0.135, -0.03, 0.01]);
    const knee = grp(hip, `Ettercap_Knee_${tag}`, [0, -0.27, 0.075]);
    const ankle = grp(knee, `Ettercap_Ankle_${tag}`, [0, -0.24, -0.085]);
    const foot = grp(ankle, `Ettercap_Foot_${tag}`, [0, -0.11, 0.045]);

    rod(hip, `Coxa_${tag}`, [0, 0, 0], [0, -0.27, 0.075], 0.08, 0.056, hide, 8);
    ell(knee, `Patela_${tag}`, [0, 0, 0.012], [0.068, 0.064, 0.07], hideDark, 8);
    rod(knee, `Canela_${tag}`, [0, 0, 0], [0, -0.24, -0.085], 0.056, 0.038, stripe, 8);
    ell(ankle, `Tornozelo_${tag}`, [0, 0, 0], [0.048, 0.048, 0.048], hideDark, 7);
    rod(ankle, `Metatarso_${tag}`, [0, 0, 0], [0, -0.11, 0.045], 0.042, 0.038, hide, 7);

    // 3 splayed clawed spider-humanoid toes
    ell(foot, `Pe_${tag}`, [0, 0, 0.015], [0.062, 0.034, 0.068], hideDark, 8);
    for (const tx of [-0.046, 0, 0.046]) {
      tube(
        foot,
        `Dedo_Pe_${tag}_${tx}`,
        [
          [tx * 0.7, -0.004, 0.035],
          [tx * 1.1, -0.014, 0.11],
          [tx * 1.2, -0.025, 0.155],
        ],
        [0.018, 0.013, 0.003],
        clawMat,
        5,
        5,
      );
    }

    legs[tag] = { hip, knee, ankle, foot };
  }

  const animated: T.Object3D[] = [
    core,
    abdomen,
    chest,
    head,
    chelL,
    chelR,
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

    const bob = idle ? Math.sin(cyc) : 0;
    const coil = atk ? env(u, [[0, 0], [0.26, 1], [0.43, 0], [1, 0]]) : 0;
    const bite = atk ? env(u, [[0, 0], [0.27, 0], [0.46, 1], [0.62, 0.55], [1, 0]]) : 0;
    const flare = atk ? env(u, [[0, 0], [0.28, 1], [0.42, 0.65], [0.46, 0], [1, 0]]) : 0;
    const snap = atk ? env(u, [[0, 0], [0.4, 0], [0.46, 1], [0.62, 0.45], [1, 0]]) : 0;
    const recoil = hit ? env(u, [[0, 0], [0.28, 1], [0.6, 0.35], [1, 0]]) : 0;
    const fall = death ? smooth01((u - 0.08) / 0.78) : 0;

    // Core crouched stalker posture; collapses cleanly onto its side in Death so abdomen & legs rest on the floor.
    core.position.y +=
      (walk ? 0.032 * Math.abs(Math.sin(cyc)) : 0.015 * bob) -
      0.065 * coil -
      0.035 * bite +
      0.04 * recoil -
      0.46 * fall;
    core.position.z += -0.16 * coil + 0.42 * bite - 0.11 * recoil;
    core.rotation.set(
      0.08 - 0.16 * coil + 0.3 * bite - 0.24 * recoil + 0.18 * fall,
      walk ? 0.1 * Math.sin(cyc) : 0.04 * bob + 0.22 * fall,
      (walk ? 0.06 * Math.sin(cyc) : 0) + 0.12 * recoil + 1.44 * fall,
    );

    // Spider abdomen counter-sways & settles onto the floor in Death
    abdomen.rotation.set(
      0.06 + 0.06 * bob + (walk ? 0.08 * Math.cos(cyc * 2) : 0) + 0.22 * coil - 0.26 * bite - 0.15 * recoil + 0.12 * fall,
      (walk ? -0.14 * Math.sin(cyc) : 0.06 * Math.sin(cyc)) + 0.14 * recoil - 0.18 * fall,
      0,
    );

    // Hunched spine pitches forward into the venomous-style bite lunge
    chest.rotation.set(
      0.2 + 0.04 * bob - 0.26 * coil + 0.44 * bite - 0.28 * recoil + 0.12 * fall,
      walk ? -0.09 * Math.sin(cyc) : 0,
      -0.12 * fall,
    );

    // Head snaps forward with fangs snapping shut
    head.position.z += 0.14 * bite - 0.05 * coil;
    head.rotation.set(
      -0.2 - 0.05 * bob - 0.22 * coil + 0.38 * bite - 0.32 * recoil + 0.18 * fall,
      idle ? 0.12 * Math.sin(cyc * 0.5) : 0.15 * recoil,
      idle ? 0.05 * Math.cos(cyc) : -0.18 * fall,
    );
    chelL.rotation.set(-0.28 * flare + 0.32 * snap + 0.06 * bob + 0.2 * fall, 0.12 + 0.62 * flare - 0.34 * snap + 0.25 * fall, 0);
    chelR.rotation.set(-0.28 * flare + 0.32 * snap + 0.06 * bob + 0.2 * fall, -(0.12 + 0.62 * flare - 0.34 * snap + 0.25 * fall), 0);

    // Long gangly clawed arms crouched neatly in Idle;
    // In Death (rolled onto right side via core.rotation.z = +1.44), right arm extends FORWARD (+Z, parallel to floor)
    // and left arm drapes forward-down across chest so the body lies completely flat on y = 0!
    for (const [idx, tag] of (["R", "L"] as const).entries()) {
      const s = tag === "R" ? -1 : 1;
      const g = walk ? Math.sin(cyc + idx * Math.PI) : 0;
      arms[tag].shoulder.rotation.set(
        -0.55 + 0.06 * bob + 0.28 * g - 0.58 * coil - 0.45 * bite - 0.45 * recoil + (tag === "R" ? -1.08 : -0.58) * fall,
        s * (0.28 + 0.45 * coil - 0.62 * bite) - (tag === "R" ? 0.28 : 0.28) * fall,
        s * (0.34 + 0.5 * coil - 0.18 * bite + 0.35 * recoil) + (tag === "R" ? 0.82 : -0.68) * fall,
      );
      arms[tag].elbow.rotation.set(
        -1.15 - 0.08 * bob - 0.16 * Math.max(0, g) + 0.35 * coil - 0.12 * bite + 0.3 * recoil + (tag === "R" ? 0.55 : 0.25) * fall,
        0,
        0,
      );
      arms[tag].hand.rotation.set(0.32 - 0.3 * coil + 0.42 * bite - 0.25 * fall, 0, 0);
    }

    // Springy bipedal digitigrade spider legs; curl parallel to floor plane in Death
    for (const [idx, tag] of (["R", "L"] as const).entries()) {
      const s = tag === "R" ? -1 : 1;
      const g = walk ? Math.sin(cyc + idx * Math.PI) : 0;
      const lift = walk ? Math.max(0, Math.cos(cyc + idx * Math.PI)) : 0;
      legs[tag].hip.rotation.set(
        -0.14 - 0.52 * g + 0.14 * coil - 0.26 * bite + (tag === "R" ? -0.45 : -0.72) * fall,
        s * 0.1,
        s * 0.14 + (tag === "R" ? 0.22 : -0.28) * fall,
      );
      legs[tag].knee.rotation.set(0.16 + 0.55 * lift + 0.22 * coil + 0.68 * fall, 0, 0);
      legs[tag].ankle.rotation.set(-0.08 - 0.28 * lift - 0.12 * coil - 0.32 * fall, 0, 0);
      legs[tag].foot.rotation.set(0.06 + 0.2 * g + 0.15 * fall, 0, -s * 0.12);
    }
  };

  const clips = bakeCharacterClips(root, core, animated, pose, {
    Idle: 2.2,
    Walk: 0.88,
    Attack: 0.96,
    Hit: 0.48,
    Death: 1.26,
  });

  return { root, clips, strikeNodeName: "Strike_Tip" };
}
