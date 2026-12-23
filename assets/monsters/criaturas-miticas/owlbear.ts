// Coruja-urso (owlbear) — Large 2x2 stylized KayKit-inspired low-poly miniature.
// Heavy barrel-chested bear physique, layered owl-feather shoulder mantle, broad horned-owl head
// with hooked beak and glowing amber eyes, and massive clawed bear paws.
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

export function buildOwlbear(): BakedModelResult {
  const furMain = mat("Pelagem castanha", 0x623d24, { roughness: 0.92 });
  const furDark = mat("Pelagem sombreada", 0x3b2214, { roughness: 0.94 });
  const furBelly = mat("Pelagem peito ocre", 0x8d623b, { roughness: 0.9 });
  const plumeWarm = mat("Plumagem dourada", 0xb88148, { roughness: 0.86 });
  const plumeCream = mat("Plumagem creme", 0xe5cfa2, { roughness: 0.84 });
  const plumeDark = mat("Plumagem escura", 0x4b2e1d, { roughness: 0.9 });
  const beakMat = mat("Bico de corno", 0xd8b46e, { roughness: 0.62, metalness: 0.06 });
  const beakTip = mat("Ponta do bico", 0x34261d, { roughness: 0.58, metalness: 0.08 });
  const clawMat = mat("Garras de urso", 0x262120, { roughness: 0.52, metalness: 0.1 });
  const clawEdge = mat("Ponta das garras", 0xd9cbb0, { roughness: 0.64 });
  const eyeSocket = mat("Anel ocular", 0x22150f, { roughness: 0.92 });
  const eyeGlow = glowMat("Olho coruja âmbar", 0xffbc33, 0xe87c14, 1.15);

  const root = new T.Group();
  root.name = "Root";

  const core = grp(root, "Owlbear_Core", [0, 0.78, 0]);
  const chest = grp(core, "Owlbear_Chest", [0, 0.24, 0.04]);
  const head = grp(chest, "Owlbear_Head", [0, 0.55, 0.16]);
  const beakLow = grp(head, "Owlbear_Beak", [0, -0.065, 0.155]);
  const tail = grp(core, "Owlbear_Tail", [0, 0.04, -0.34]);

  // === HEAVY URSINE PELVIS & HAUNCHES ===
  loft(
    core,
    "Quadril_Urso",
    [
      { center: [0, -0.06, -0.02], rx: 0.36, ry: 0.3 },
      { center: [0, 0.1, 0.0], rx: 0.42, ry: 0.34 },
      { center: [0, 0.26, 0.02], rx: 0.39, ry: 0.32 },
    ],
    furMain,
    12,
  );
  ell(core, "Ventre_Urso", [0, 0.11, 0.2], [0.27, 0.22, 0.18], furBelly, 10);
  // Stubby rounded bear tail
  ell(tail, "Cauda_Curta", [0, 0.02, -0.05], [0.11, 0.095, 0.11], furDark, 8);

  // === MASSIVE BARREL CHEST & LAYERED OWL PLUMAGE MANTLE ===
  loft(
    chest,
    "Torso_Urso",
    [
      { center: [0, -0.04, 0], rx: 0.39, ry: 0.32 },
      { center: [0, 0.18, 0.04], rx: 0.49, ry: 0.39, ridge: 0.06 },
      { center: [0, 0.4, 0.05], rx: 0.46, ry: 0.36, ridge: 0.08 },
      { center: [0, 0.54, 0.04], rx: 0.31, ry: 0.26 },
    ],
    furMain,
    12,
  );
  // Feathered tawny breast bib (instantly signals owl-chest markings!)
  loft(
    chest,
    "Peito_Plumas",
    [
      { center: [0, 0.03, 0.28], rx: 0.24, ry: 0.09 },
      { center: [0, 0.24, 0.34], rx: 0.3, ry: 0.11 },
      { center: [0, 0.43, 0.29], rx: 0.26, ry: 0.1 },
    ],
    plumeCream,
    10,
  );
  // Barred owl breast feather chevrons
  for (let row = 0; row < 3; row++) {
    const y = 0.14 + row * 0.12;
    const count = row === 1 ? 4 : 3;
    for (let i = 0; i < count; i++) {
      const fx = (i - (count - 1) / 2) * 0.125;
      plate(
        chest,
        `Pena_Peito_${row}_${i}`,
        [
          [-0.045, 0.05],
          [0.045, 0.05],
          [0.035, -0.045],
          [0, -0.075],
          [-0.035, -0.045],
        ],
        0.02,
        (row + i) % 2 === 0 ? plumeWarm : plumeDark,
        [fx, y, 0.38 - Math.abs(fx) * 0.16 + (row === 1 ? 0.025 : 0)],
        [0.14, fx * 0.65, 0],
        0.004,
      );
    }
  }

  // Heavy muscular shoulder hump & radial collar of layered owl feathers
  ell(chest, "Corcova_Ombros", [0, 0.44, -0.06], [0.46, 0.22, 0.34], plumeDark, 10);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    const x = Math.cos(a) * 0.38;
    const z = Math.sin(a) * 0.3 + 0.02;
    const backBoost = z < 0 ? 0.08 : 0;
    tube(
      chest,
      `Pluma_Manto_${i}`,
      [
        [x * 0.78, 0.5, z * 0.78],
        [x * 1.12, 0.42 + backBoost * 0.3, z * 1.12 - backBoost],
        [x * 1.3, 0.25 - backBoost * 0.2, z * 1.24 - backBoost * 1.3],
      ],
      [0.082, 0.068, 0.012],
      i % 3 === 0 ? plumeCream : i % 3 === 1 ? plumeWarm : plumeDark,
      5,
      5,
      0.52,
    );
  }
  // Upper-back scalloped plumage cape
  for (const s of [-1, -0.45, 0, 0.45, 1]) {
    plate(
      chest,
      `Capa_Pluma_${s}`,
      [
        [-0.085, 0.14],
        [0.085, 0.14],
        [0.07, -0.14],
        [0, -0.22],
        [-0.07, -0.14],
      ],
      0.032,
      Math.abs(s) < 0.2 || Math.abs(s) > 0.8 ? plumeWarm : plumeDark,
      [s * 0.28, 0.32, -0.34 + Math.abs(s) * 0.08],
      [-0.24, -s * 0.52, 0],
      0.006,
    );
  }

  // === BROAD GREAT-HORNED OWL HEAD, FACIAL DISCS, EAR TUFTS & HOOKED BEAK ===
  ell(head, "Cranio_Coruja", [0, 0.12, -0.01], [0.27, 0.225, 0.24], plumeWarm, 12);
  ell(head, "Coroa_Plumas", [0, 0.25, -0.04], [0.23, 0.11, 0.21], plumeDark, 10);
  // Chin & throat feather ruff
  ell(head, "Garganta_Plumas", [0, -0.06, 0.05], [0.22, 0.1, 0.17], plumeCream, 9);

  for (const s of [-1, 1]) {
    // Iconic rounded cream owl facial discs framing the huge golden eyes
    ell(
      head,
      `Disco_Facial_${s}`,
      [s * 0.12, 0.11, 0.155],
      [0.135, 0.132, 0.072],
      plumeCream,
      10,
      [0.06, s * 0.26, 0],
    );
    ell(
      head,
      `Borda_Disco_${s}`,
      [s * 0.135, 0.105, 0.135],
      [0.15, 0.145, 0.065],
      plumeDark,
      10,
      [0.06, s * 0.26, 0],
    );
    // Deep raptor eye socket + huge luminous amber owl eye
    ell(head, `Orbita_${s}`, [s * 0.112, 0.12, 0.205], [0.068, 0.062, 0.038], eyeSocket, 9);
    ell(head, `Olho_${s}`, [s * 0.114, 0.12, 0.224], [0.049, 0.047, 0.026], eyeGlow, 9);
    ell(head, `Pupila_${s}`, [s * 0.116, 0.12, 0.244], [0.021, 0.028, 0.012], eyeSocket, 7);

    // Swept feathered ear-tufts ("horns" of a great horned owl!)
    tube(
      head,
      `Tufo_Orelha_${s}`,
      [
        [s * 0.13, 0.23, 0.08],
        [s * 0.25, 0.34, 0.02],
        [s * 0.35, 0.43, -0.04],
      ],
      [0.066, 0.046, 0.01],
      plumeDark,
      6,
      6,
      0.65,
    );
    tube(
      head,
      `Tufo_Orelha_Claro_${s}`,
      [
        [s * 0.12, 0.21, 0.11],
        [s * 0.23, 0.3, 0.06],
        [s * 0.31, 0.36, 0.02],
      ],
      [0.046, 0.03, 0.008],
      plumeWarm,
      5,
      5,
      0.65,
    );
    // Cheek feather fans
    tube(
      head,
      `Tufo_Bochecha_${s}`,
      [
        [s * 0.2, 0.04, 0.05],
        [s * 0.29, -0.02, 0.02],
        [s * 0.31, -0.1, -0.02],
      ],
      [0.065, 0.048, 0.012],
      plumeWarm,
      5,
      5,
      0.6,
    );
  }

  // Fierce curved upper raptor beak
  tube(
    head,
    "Bico_Superior",
    [
      [0, 0.08, 0.21],
      [0, 0.055, 0.32],
      [0, -0.025, 0.375],
      [0, -0.105, 0.355],
    ],
    [0.084, 0.066, 0.036, 0.008],
    beakMat,
    7,
    6,
    1.15,
  );
  ell(head, "Cera_Bico", [0, 0.095, 0.235], [0.072, 0.042, 0.052], beakTip, 8);
  // Articulated lower beak mandible
  tube(
    beakLow,
    "Bico_Inferior",
    [
      [0, 0.01, 0.0],
      [0, -0.015, 0.095],
      [0, -0.005, 0.155],
    ],
    [0.058, 0.042, 0.01],
    beakTip,
    5,
    6,
    0.85,
  );

  // === MASSIVE FEATHER-SHOULDERED BEAR FORELIMBS & CLAWED PAWS ===
  const arms: Record<"L" | "R", { shoulder: T.Group; elbow: T.Group; hand: T.Group }> = {} as never;
  for (const s of [-1, 1]) {
    const tag = s === -1 ? "R" : "L";
    const shoulder = grp(chest, `Owlbear_Shoulder_${tag}`, [s * 0.5, 0.36, 0.04]);
    const elbow = grp(shoulder, `Owlbear_Elbow_${tag}`, [s * 0.06, -0.37, -0.02]);
    const hand = grp(elbow, `Owlbear_Hand_${tag}`, [0, -0.33, 0.06]);

    // Feathered shoulder pauldrons merging owl mantle into massive bear arms
    ell(shoulder, `Ombro_Plumas_${tag}`, [s * 0.03, 0.04, 0], [0.22, 0.18, 0.22], plumeDark, 10);
    for (let f = 0; f < 4; f++) {
      const a = -0.5 + f * 0.35;
      plate(
        shoulder,
        `Pena_Braco_${tag}_${f}`,
        [
          [-0.06, 0.09],
          [0.06, 0.09],
          [0.048, -0.1],
          [0, -0.15],
          [-0.048, -0.1],
        ],
        0.026,
        f % 2 === 0 ? plumeWarm : plumeCream,
        [s * (0.17 - Math.abs(a) * 0.05), -0.04 - f * 0.025, Math.sin(a) * 0.16],
        [0, s * (Math.PI / 2 - a * 0.8), s * 0.22],
        0.005,
      );
    }

    // Thick muscular bear upper arm
    loft(
      shoulder,
      `Braco_Urso_${tag}`,
      [
        { center: [0, -0.02, 0], rx: 0.165, ry: 0.165 },
        { center: [s * 0.03, -0.18, 0], rx: 0.175, ry: 0.17 },
        { center: [s * 0.05, -0.36, -0.02], rx: 0.145, ry: 0.145 },
      ],
      furMain,
      10,
    );
    ell(elbow, `Cotovelo_${tag}`, [0, 0, 0], [0.138, 0.132, 0.142], furDark, 9);

    // Massive bear forearm
    loft(
      elbow,
      `Antebraco_${tag}`,
      [
        { center: [0, -0.02, 0], rx: 0.145, ry: 0.145 },
        { center: [0, -0.17, 0.03], rx: 0.155, ry: 0.15 },
        { center: [0, -0.32, 0.055], rx: 0.135, ry: 0.125 },
      ],
      furDark,
      10,
    );

    // Broad clawed bear paw with 4 curved lethal claws + thumb claw
    ell(hand, `Pata_Mao_${tag}`, [0, -0.075, 0.05], [0.155, 0.115, 0.135], furDark, 10);
    ell(hand, `Almofada_${tag}`, [0, -0.105, 0.09], [0.11, 0.07, 0.06], furBelly, 8);
    for (let ci = 0; ci < 4; ci++) {
      const cx = (ci - 1.5) * 0.075;
      const len = ci === 1 || ci === 2 ? 0.24 : 0.2;
      tube(
        hand,
        `Garra_Mao_${tag}_${ci}`,
        [
          [cx, -0.09, 0.14],
          [cx * 1.08, -0.135 - len * 0.35, 0.235 + len * 0.22],
          [cx * 1.05, -0.19 - len * 0.65, 0.245 + len * 0.12],
        ],
        [0.033, 0.021, 0.004],
        ci % 2 === 0 ? clawMat : clawEdge,
        6,
        5,
      );
    }
    // Inner dewclaw
    tube(
      hand,
      `Polegar_${tag}`,
      [
        [-s * 0.13, -0.07, 0.06],
        [-s * 0.18, -0.13, 0.14],
        [-s * 0.15, -0.2, 0.18],
      ],
      [0.032, 0.02, 0.004],
      clawMat,
      5,
      5,
    );

    arms[tag] = { shoulder, elbow, hand };
  }

  // Impact contact marker at right paw leading claw tips
  grp(arms.R.hand, "Strike_Tip", [0, -0.28, 0.3]);

  // === STURDY PLANTIGRADE BEAR LEGS & BROAD CLAWED FEET ===
  const legs: Record<"L" | "R", { hip: T.Group; knee: T.Group; foot: T.Group }> = {} as never;
  for (const s of [-1, 1]) {
    const tag = s === -1 ? "R" : "L";
    const hip = grp(core, `Owlbear_Hip_${tag}`, [s * 0.25, -0.04, -0.01]);
    const knee = grp(hip, `Owlbear_Knee_${tag}`, [s * 0.03, -0.37, 0.05]);
    const foot = grp(knee, `Owlbear_Foot_${tag}`, [0, -0.34, -0.03]);

    loft(
      hip,
      `Coxa_Urso_${tag}`,
      [
        { center: [0, 0.02, 0], rx: 0.19, ry: 0.19 },
        { center: [s * 0.02, -0.18, 0.025], rx: 0.18, ry: 0.175 },
        { center: [s * 0.03, -0.36, 0.045], rx: 0.145, ry: 0.145 },
      ],
      furMain,
      10,
    );
    ell(knee, `Joelho_Urso_${tag}`, [0, 0, 0.015], [0.142, 0.135, 0.142], furDark, 9);
    loft(
      knee,
      `Canela_Urso_${tag}`,
      [
        { center: [0, -0.01, 0], rx: 0.14, ry: 0.14 },
        { center: [0, -0.17, -0.015], rx: 0.132, ry: 0.13 },
        { center: [0, -0.33, -0.025], rx: 0.122, ry: 0.12 },
      ],
      furDark,
      10,
    );
    ell(foot, `Pe_Urso_${tag}`, [0, -0.02, 0.07], [0.155, 0.072, 0.2], furDark, 10);
    for (let ti = 0; ti < 4; ti++) {
      const tx = (ti - 1.5) * 0.068;
      tube(
        foot,
        `Garra_Pe_${tag}_${ti}`,
        [
          [tx * 0.85, -0.03, 0.21],
          [tx * 1.05, -0.045, 0.295],
          [tx * 1.06, -0.068, 0.325],
        ],
        [0.026, 0.017, 0.004],
        clawMat,
        5,
        5,
      );
    }

    legs[tag] = { hip, knee, foot };
  }

  const animated: T.Object3D[] = [
    core,
    chest,
    head,
    beakLow,
    tail,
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
    const swipe = atk ? env(u, [[0, 0], [0.28, 0], [0.44, 1], [0.64, 0.45], [1, 0]]) : 0;
    const followL = atk ? env(u, [[0, 0], [0.45, 0], [0.64, 0.78], [1, 0]]) : 0;
    const recoil = hit ? env(u, [[0, 0], [0.28, 1], [0.62, 0.34], [1, 0]]) : 0;
    const kneel = death ? env(u, [[0, 0], [0.25, 1], [0.54, 0], [1, 0]]) : 0;
    const fall = death ? smooth01((u - 0.12) / 0.8) : 0;

    // Bear stance: heavy planted core, lumbering walk sway, flat forward-side collapse in Death
    core.position.y +=
      (walk ? 0.044 * Math.abs(Math.sin(cyc)) : 0.022 * breath) +
      0.06 * windup -
      0.045 * swipe -
      0.045 * recoil -
      0.16 * kneel -
      0.72 * fall;
    core.position.z += -0.12 * windup + 0.32 * swipe - 0.12 * recoil + 0.16 * fall;
    core.rotation.set(
      0.08 - 0.16 * windup + 0.22 * swipe - 0.18 * recoil + 0.18 * kneel + 1.38 * fall,
      -0.42 * windup + 0.46 * swipe - 0.22 * followL + (walk ? 0.11 * Math.sin(cyc) : 0) + 0.15 * recoil + 0.14 * fall,
      (walk ? 0.075 * Math.sin(cyc) : 0) + 0.24 * fall + 0.1 * recoil,
    );

    // Barrel chest puffs on windup and drives through the maul; flattens onto floor in Death
    chest.rotation.set(
      0.14 + 0.035 * breath - 0.24 * windup + 0.28 * swipe - 0.22 * recoil - 0.14 * fall,
      -0.42 * windup + 0.48 * swipe - 0.26 * followL + (walk ? -0.1 * Math.sin(cyc) : 0),
      -0.08 * windup + 0.08 * swipe,
    );

    // Alert avian head turns in Idle, screeches forward in Attack, rests sideways on ground in Death
    const owlTick = idle ? Math.sin(cyc) * 0.18 + Math.sin(cyc * 2) * 0.06 : 0;
    head.rotation.set(
      -0.14 - 0.04 * breath - 0.2 * windup + 0.22 * swipe - 0.26 * recoil - 0.26 * fall,
      owlTick + 0.26 * windup - 0.2 * swipe + 0.18 * recoil + 0.65 * fall,
      (idle ? 0.08 * Math.sin(cyc * 2) : 0) - 0.25 * fall,
    );
    // Beak opens wide during screech/windup and snaps shut near claw impact
    beakLow.rotation.x = 0.05 + 0.56 * windup + 0.18 * swipe + 0.34 * recoil + 0.38 * fall;
    tail.rotation.x = 0.15 + 0.1 * breath + 0.2 * fall;

    // Right massive bear arm — high ursine swipe peaking straight forward; sprawls flat along ground in Death
    const rWalk = walk ? Math.sin(cyc) : 0;
    arms.R.shoulder.rotation.set(
      -0.34 + 0.05 * breath + 0.34 * rWalk - 1.52 * windup - 1.32 * swipe + 0.44 * recoil + 0.42 * fall,
      -0.16 - 0.52 * windup + 0.55 * swipe + 0.14 * fall,
      -0.18 - 0.68 * windup + 0.26 * swipe - 0.34 * recoil - 0.92 * fall,
    );
    arms.R.elbow.rotation.set(
      -0.64 - 0.05 * breath - 0.16 * Math.max(0, rWalk) - 0.28 * windup + 0.54 * swipe - 0.2 * recoil + 0.52 * fall,
      0,
      0,
    );
    arms.R.hand.rotation.set(0.14 - 0.34 * windup + 0.42 * swipe - 0.1 * fall, 0, -0.1 * swipe);

    // Left massive bear arm — counter-balance & secondary raking follow-through; sprawls outward flat in Death
    const lWalk = walk ? -Math.sin(cyc) : 0;
    arms.L.shoulder.rotation.set(
      -0.38 - 0.05 * breath + 0.34 * lWalk + 0.32 * windup - 0.98 * followL + 0.4 * recoil + 0.44 * fall,
      0.18 + 0.24 * windup - 0.38 * followL - 0.14 * fall,
      0.2 + 0.26 * windup + 0.14 * swipe + 0.38 * recoil + 0.94 * fall,
    );
    arms.L.elbow.rotation.set(
      -0.68 - 0.14 * Math.max(0, lWalk) - 0.2 * windup + 0.28 * followL + 0.56 * fall,
      0,
      0,
    );
    arms.L.hand.rotation.set(0.14 + 0.3 * followL, 0, 0);

    // Heavy plantigrade bear legs stretch cleanly behind along ground plane in Death
    for (const [idx, tag] of (["R", "L"] as const).entries()) {
      const s = tag === "R" ? -1 : 1;
      const g = walk ? Math.sin(cyc + idx * Math.PI) : 0;
      const lift = walk ? Math.max(0, Math.cos(cyc + idx * Math.PI)) : 0;
      const step = tag === "L" ? 0.28 * swipe - 0.12 * windup : -0.22 * swipe + 0.15 * windup;
      legs[tag].hip.rotation.set(
        -0.18 - 0.42 * g - step + 0.15 * recoil + 0.16 * fall,
        s * 0.1,
        s * 0.08 + s * 0.14 * fall,
      );
      legs[tag].knee.rotation.set(
        0.28 + 0.46 * lift + (tag === "L" ? 0.2 * swipe : 0.12 * windup) + 0.32 * kneel - 0.18 * fall,
        0,
        0,
      );
      legs[tag].foot.rotation.set(-0.1 + 0.16 * g - 0.18 * lift + 0.48 * fall, 0, -s * 0.06);
    }
  };

  const clips = bakeCharacterClips(root, core, animated, pose, {
    Idle: 2.4,
    Walk: 1.06,
    Attack: 1.12,
    Hit: 0.5,
    Death: 1.38,
  });

  return { root, clips, strikeNodeName: "Strike_Tip" };
}
