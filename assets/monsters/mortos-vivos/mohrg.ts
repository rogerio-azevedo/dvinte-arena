// Mohrg (mohrg) — Medium 1x1 stylized KayKit-inspired low-poly miniature.
// Hunched darkened skeleton entwined with stylized deep-plum visceral tendrils through its ribcage
// and a prominent 3-joint articulated purple tongue; heavy bony fist slam matching executable SRD sheet
// (no helmet/sword, visually distinct from regular skeletons, no graphic gore or fake paralysis).
import * as T from "three";
import {
  TAU,
  bakeCharacterClips,
  box,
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

export function buildMohrg(): BakedModelResult {
  const boneMain = mat("Osso envelhecido", 0xe3d3ae, { roughness: 0.8 });
  const boneDark = mat("Osso manchado", 0x826344, { roughness: 0.86 });
  const jointDark = mat("Articulação escura", 0x3b332d, { roughness: 0.92 });
  const tendrilDeep = mat("Gavinha púrpura escura", 0x5c2039, { roughness: 0.72, metalness: 0.08 });
  const tendrilMid = mat("Gavinha carmesim-ameixa", 0xa2315b, { roughness: 0.7, metalness: 0.08 });
  const tendrilDark = mat("Gavinha sombreada", 0x3b1526, { roughness: 0.78 });
  const tongueMain = mat("Língua roxa", 0x9638bc, { roughness: 0.56, metalness: 0.08 });
  const tongueTip = mat("Ponta língua roxa", 0xc872f0, { roughness: 0.48, metalness: 0.1 });
  const eyeSocket = mat("Órbita vazia", 0x161118, { roughness: 0.96 });
  const eyeGlow = glowMat("Centelha necrótica", 0xd46bff, 0x9829d6, 1.05);

  const root = new T.Group();
  root.name = "Root";

  const core = grp(root, "Mohrg_Core", [0, 0.67, 0]);
  const spine = grp(core, "Mohrg_Spine", [0, 0.13, -0.01]);
  const chest = grp(spine, "Mohrg_Chest", [0, 0.16, 0.02]);
  const head = grp(chest, "Mohrg_Head", [0, 0.34, 0.07]);
  const jaw = grp(head, "Mohrg_Jaw", [0, -0.068, 0.045]);

  // === SKELETAL PELVIS & COILED VISCERAL WAIST TENDRILS ===
  loft(
    core,
    "Pelve_Ossea",
    [
      { center: [0, -0.05, 0], rx: 0.145, ry: 0.105 },
      { center: [0, 0.04, 0], rx: 0.165, ry: 0.118 },
      { center: [0, 0.12, 0], rx: 0.12, ry: 0.09 },
    ],
    boneDark,
    10,
  );
  // Stylized coiled deep-plum tendrils weaving out of pelvis & lower spine
  for (let ti = 0; ti < 4; ti++) {
    const a = (ti / 4) * TAU + 0.4;
    tube(
      core,
      `Gavinha_Pelve_${ti}`,
      [
        [Math.cos(a) * 0.08, 0.1, Math.sin(a) * 0.07],
        [Math.cos(a + 0.4) * 0.19, 0.02, Math.sin(a + 0.4) * 0.15],
        [Math.cos(a + 0.7) * 0.17, -0.14, Math.sin(a + 0.7) * 0.14],
      ],
      [0.036, 0.028, 0.012],
      ti % 2 === 0 ? tendrilDeep : tendrilMid,
      6,
      5,
    );
  }

  // === CROOKED BONY SPINE, HOLLOW RIBCAGE & ENTWIMED STYLIZED TENDRILS ===
  rod(spine, "Coluna_Lombar", [0, -0.02, -0.04], [0, 0.17, -0.02], 0.046, 0.044, boneMain, 7);
  // Coiled tendrils spiraling tightly around the exposed lumbar column
  tube(
    spine,
    "Espiral_Lombar_1",
    [
      [0.09, -0.01, 0.05],
      [0.12, 0.06, -0.04],
      [-0.08, 0.12, -0.09],
      [-0.1, 0.17, 0.04],
    ],
    [0.042, 0.038, 0.034, 0.03],
    tendrilMid,
    7,
    6,
  );
  tube(
    spine,
    "Espiral_Lombar_2",
    [
      [-0.09, -0.01, 0.06],
      [-0.04, 0.07, 0.1],
      [0.11, 0.13, 0.04],
      [0.08, 0.17, -0.06],
    ],
    [0.038, 0.035, 0.032, 0.026],
    tendrilDeep,
    7,
    6,
  );

  // Thoracic spine, sternum & 4 pairs of prominent curved skeletal ribs
  rod(chest, "Coluna_Toracica", [0, -0.01, -0.06], [0, 0.31, -0.03], 0.048, 0.046, boneMain, 7);
  box(chest, "Esterno_Mohrg", [0, 0.16, 0.115], [0.075, 0.21, 0.032], boneMain);
  for (let vi = 0; vi < 5; vi++) {
    tube(
      chest,
      `Espinho_Dorsal_${vi}`,
      [
        [0, 0.03 + vi * 0.064, -0.085],
        [0, 0.05 + vi * 0.064, -0.165],
      ],
      [0.024, 0.006],
      boneDark,
      4,
      5,
    );
  }
  for (let ri = 0; ri < 4; ri++) {
    const ry = 0.04 + ri * 0.066;
    const rx = 0.155 + (ri === 2 ? 0.045 : ri === 1 ? 0.032 : ri === 3 ? 0.02 : 0);
    for (const s of [-1, 1]) {
      tube(
        chest,
        `Costela_${s}_${ri}`,
        [
          [s * 0.025, ry, -0.065],
          [s * rx, ry + 0.012, 0.02],
          [s * (rx * 0.72), ry - 0.006, 0.115],
          [s * 0.03, ry - 0.012, 0.118],
        ],
        [0.02, 0.022, 0.02, 0.016],
        ri % 2 === 0 ? boneMain : boneDark,
        6,
        5,
      );
    }
  }
  // Stylized coiled core tendrils woven inside and erupting subtly through the ribcage
  ell(chest, "Nucleo_Gavinhas", [0, 0.14, 0.01], [0.125, 0.14, 0.09], tendrilDark, 9);
  for (let ti = 0; ti < 4; ti++) {
    const s = ti % 2 === 0 ? 1 : -1;
    const y0 = 0.06 + ti * 0.055;
    tube(
      chest,
      `Gavinha_Torax_${ti}`,
      [
        [s * 0.05, y0, 0.04],
        [s * 0.21, y0 + 0.03, 0.08],
        [s * 0.24, y0 - 0.04, -0.04],
        [s * 0.14, y0 + 0.02, -0.13],
      ],
      [0.034, 0.03, 0.024, 0.016],
      ti % 2 === 0 ? tendrilMid : tendrilDeep,
      6,
      5,
    );
  }
  // Heavy bony clavicles & warped cervical spine
  for (const s of [-1, 1]) {
    rod(chest, `Clavicula_M_${s}`, [0, 0.285, 0.085], [s * 0.23, 0.295, 0.0], 0.028, 0.026, boneMain, 6);
  }
  rod(chest, "Pescoco_Osso", [0, 0.29, -0.02], [0, 0.365, 0.055], 0.048, 0.042, boneDark, 7);

  // === WARPED SKELETAL SKULL, VIOLET EYE EMBERS & 3-JOINT ARTICULATED PURPLE TONGUE ===
  ell(head, "Cranio_Mohrg", [0, 0.082, -0.005], [0.138, 0.142, 0.148], boneMain, 11);
  // Heavy jagged brow ridge & cheekbones
  box(head, "Arco_Cranio", [0, 0.115, 0.118], [0.22, 0.042, 0.065], boneMain, [0.18, 0, 0]);
  ell(head, "Maxilar_Sup", [0, 0.005, 0.105], [0.095, 0.055, 0.078], boneDark, 9);
  for (const s of [-1, 1]) {
    ell(head, `Zigoma_${s}`, [s * 0.105, 0.042, 0.092], [0.042, 0.036, 0.048], boneMain, 7);
    ell(head, `Orbita_Mohrg_${s}`, [s * 0.056, 0.08, 0.125], [0.044, 0.038, 0.03], eyeSocket, 8);
    ell(head, `Olho_Mohrg_${s}`, [s * 0.056, 0.08, 0.148], [0.02, 0.018, 0.012], eyeGlow, 7);
  }
  box(head, "Fossa_Nasal", [0, 0.042, 0.145], [0.028, 0.036, 0.024], eyeSocket);
  // Upper teeth ridge
  for (const tx of [-0.048, -0.016, 0.016, 0.048]) {
    box(head, `Dente_Sup_${tx}`, [tx, -0.036, 0.156], [0.02, 0.026, 0.016], boneMain);
  }
  // Hinged skeletal jaw
  ell(jaw, "Mandibula_Mohrg", [0, -0.014, 0.048], [0.086, 0.044, 0.095], boneMain, 9);
  for (const tx of [-0.042, 0, 0.042]) {
    box(jaw, `Dente_Inf_${tx}`, [tx, 0.022, 0.115], [0.02, 0.024, 0.016], boneDark);
  }

  // Prominent 3-joint articulated purple tongue (`Mohrg_Tongue_0 -> 1 -> 2`) emerging from the jaw!
  const tongue0 = grp(jaw, "Mohrg_Tongue_0", [0, 0.015, 0.075]);
  const tongue1 = grp(tongue0, "Mohrg_Tongue_1", [0, -0.01, 0.135]);
  const tongue2 = grp(tongue1, "Mohrg_Tongue_2", [0, -0.02, 0.145]);
  tube(
    tongue0,
    "Lingua_Seg0",
    [
      [0, 0, 0],
      [0, -0.005, 0.07],
      [0, -0.01, 0.135],
    ],
    [0.034, 0.03, 0.026],
    tongueMain,
    6,
    6,
    0.72,
  );
  tube(
    tongue1,
    "Lingua_Seg1",
    [
      [0, 0, 0],
      [0, -0.012, 0.075],
      [0, -0.02, 0.145],
    ],
    [0.026, 0.022, 0.018],
    tongueMain,
    6,
    6,
    0.72,
  );
  tube(
    tongue2,
    "Lingua_Seg2",
    [
      [0, 0, 0],
      [0, -0.01, 0.07],
      [0, 0.008, 0.135],
    ],
    [0.018, 0.013, 0.005],
    tongueTip,
    6,
    6,
    0.75,
  );

  head.scale.setScalar(1.18);
  for (const s of [-1,1]) {
    rod(head, `Crista_${s}`, [s*.018,.104,.156],[s*.115,.153,.118],.018,.028,boneDark,6);
    rod(head, `Presa_${s}`, [s*.071,-.023,.152],[s*.064,-.092,.173],.015,.003,boneMain,6);
    tube(tongue2, `Gancho_${s}`, [[0,0,.077],[s*.037,.017,.119],[s*.018,.044,.153]], [.014,.012,.002],tongueTip,6,6,.86);
  }
  // === HEAVY SKELETAL ARMS WRAPPED IN TENDRILS & BONY SLAM FISTS ===
  const arms: Record<"L" | "R", { shoulder: T.Group; elbow: T.Group; hand: T.Group }> = {} as never;
  for (const s of [-1, 1]) {
    const tag = s === -1 ? "R" : "L";
    const shoulder = grp(chest, `Mohrg_Shoulder_${tag}`, [s * 0.245, 0.275, 0.015]);
    const elbow = grp(shoulder, `Mohrg_Elbow_${tag}`, [s * 0.02, -0.27, -0.01]);
    const hand = grp(elbow, `Mohrg_Hand_${tag}`, [0, -0.265, 0.025]);

    ell(shoulder, `Ombro_Osso_${tag}`, [0, 0, 0], [0.074, 0.068, 0.072], boneMain, 8);
    // Coiled tendril gripping upper arm bone
    rod(shoulder, `Umero_${tag}`, [0, -0.01, 0], [s * 0.02, -0.265, -0.01], 0.044, 0.038, boneMain, 7);
    tube(
      shoulder,
      `Gavinha_Braco_${tag}`,
      [
        [s * 0.05, -0.02, 0.04],
        [-s * 0.04, -0.11, 0.05],
        [s * 0.06, -0.2, -0.04],
        [s * 0.02, -0.27, 0.03],
      ],
      [0.024, 0.022, 0.02, 0.016],
      tendrilMid,
      6,
      5,
    );

    ell(elbow, `Cotovelo_Osso_${tag}`, [0, 0, 0], [0.056, 0.054, 0.056], jointDark, 8);
    for (let j=0;j<3;j++){
      ell(shoulder,`Escapula_${tag}_${j}`,[s*.034,-j*.039,.012],[.093-j*.009,.05,.094],j===1?boneDark:boneMain,8);
      rod(elbow,`Espora_${tag}_${j}`,[s*.042,-.052-j*.059,0],[s*(.135-j*.019),.037-j*.064,-.032],.036,.003,boneDark,5);
    }
    tube(elbow, `Gavinha_Pulso_${tag}`, [[s*.046,0,.02],[0,-.082,.074],[-s*.062,-.131,.011],[0,-.176,-.049],[s*.061,-.236,.039]], [.028,.032,.026,.021,.014],tendrilMid,10,6,.95);
    // Twin radius/ulna style thick skeletal forearm
    rod(elbow, `Radio_${tag}`, [s * 0.022, -0.01, 0.01], [s * 0.018, -0.26, 0.025], 0.026, 0.024, boneMain, 6);
    rod(elbow, `Ulna_${tag}`, [-s * 0.02, -0.01, -0.012], [-s * 0.018, -0.26, 0.01], 0.026, 0.024, boneDark, 6);
    tube(
      elbow,
      `Gavinha_Antebraco_${tag}`,
      [
        [0, -0.04, 0.04],
        [s * 0.045, -0.14, 0.0],
        [0, -0.23, 0.045],
      ],
      [0.02, 0.018, 0.015],
      tendrilDeep,
      5,
      5,
    );

    // Heavy ossified skeletal fist (Str 21 `slam`!)
    ell(hand, `Punho_Osso_${tag}`, [0, -0.052, 0.025], [0.072, 0.076, 0.068], boneMain, 8);
    for (let fi = 0; fi < 3; fi++) {
      const fx = (fi - 1) * 0.036;
      tube(
        hand,
        `Falange_${tag}_${fi}`,
        [
          [fx, -0.088, 0.052],
          [fx * 1.12, -0.148, 0.105],
          [fx * 1.05, -0.195, 0.095],
        ],
        [0.018, 0.013, 0.005],
        boneDark,
        5,
        5,
      );
    }

    arms[tag] = { shoulder, elbow, hand };
  }

  grp(arms.R.hand, "Strike_Tip", [0, -0.14, 0.12]);

  // === SKELETAL LEGS & BONY FEET ===
  const legs: Record<"L" | "R", { hip: T.Group; knee: T.Group; foot: T.Group }> = {} as never;
  for (const s of [-1, 1]) {
    const tag = s === -1 ? "R" : "L";
    const hip = grp(core, `Mohrg_Hip_${tag}`, [s * 0.115, -0.03, 0]);
    const knee = grp(hip, `Mohrg_Knee_${tag}`, [0, -0.315, 0.035]);
    const foot = grp(knee, `Mohrg_Foot_${tag}`, [0, -0.305, -0.025]);

    ell(hip, `Artic_Quadril_${tag}`, [0, 0, 0], [0.056, 0.054, 0.054], jointDark, 7);
    rod(hip, `Femur_${tag}`, [0, 0, 0], [0, -0.31, 0.035], 0.048, 0.042, boneMain, 7);
    ell(knee, `Patela_${tag}`, [0, 0, 0.02], [0.054, 0.054, 0.056], boneDark, 7);
    rod(knee, `Tibia_${tag}`, [0, 0, 0], [0, -0.3, -0.025], 0.044, 0.036, boneMain, 7);
    ell(foot, `Pe_Osso_${tag}`, [0, -0.02, 0.055], [0.068, 0.036, 0.125], boneDark, 8);
    for (const tx of [-0.036, 0, 0.036]) {
      rod(foot, `Dedo_Pe_${tag}_${tx}`, [tx, -0.025, 0.1], [tx * 1.1, -0.035, 0.175], 0.014, 0.008, boneMain, 5);
    }

    legs[tag] = { hip, knee, foot };
  }

  const animated: T.Object3D[] = [
    core,
    spine,
    chest,
    head,
    jaw,
    tongue0,
    tongue1,
    tongue2,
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
    const slam = atk ? env(u, [[0, 0], [0.28, 0], [0.445, 1], [0.64, 0.48], [1, 0]]) : 0;
    const tongueLash = atk ? env(u, [[0, 0], [0.28, 0], [0.46, 1], [0.7, 0.4], [1, 0]]) : 0;
    const recoil = hit ? env(u, [[0, 0], [0.28, 1], [0.62, 0.34], [1, 0]]) : 0;
    const crumble = death ? env(u, [[0, 0], [0.25, 1], [0.55, 0], [1, 0]]) : 0;
    const fall = death ? smooth01((u - 0.12) / 0.8) : 0;

    // Hunched feral skeletal predator stance; collapses flat forward in Death
    core.position.y +=
      (walk ? 0.04 * Math.abs(Math.sin(cyc)) : 0.016 * breath) -
      0.06 * windup -
      0.04 * slam -
      0.045 * recoil -
      0.16 * crumble -
      0.58 * fall;
    core.position.z += -0.12 * windup + 0.34 * slam - 0.1 * recoil + 0.16 * fall;
    core.rotation.set(
      0.12 - 0.14 * windup + 0.24 * slam - 0.18 * recoil + 0.18 * crumble + 1.38 * fall,
      -0.46 * windup + 0.52 * slam + (walk ? 0.12 * Math.sin(cyc) : 0) + 0.16 * recoil + 0.14 * fall,
      (walk ? 0.06 * Math.sin(cyc) : 0) + 0.16 * fall + 0.09 * recoil,
    );

    spine.rotation.set(0.18 + 0.03 * breath - 0.14 * windup + 0.2 * slam - 0.12 * fall, 0, 0);
    chest.rotation.set(
      0.2 + 0.035 * breath - 0.22 * windup + 0.26 * slam - 0.22 * recoil - 0.14 * fall,
      -0.44 * windup + 0.5 * slam + (walk ? -0.1 * Math.sin(cyc) : 0),
      -0.08 * windup + 0.08 * slam,
    );

    head.rotation.set(
      -0.28 - 0.04 * breath - 0.16 * windup + 0.16 * slam - 0.26 * recoil - 0.22 * fall,
      (idle ? 0.14 * Math.sin(cyc) : 0) + 0.28 * windup - 0.24 * slam + 0.2 * recoil + 0.62 * fall,
      (idle ? 0.05 * Math.sin(cyc * 2) : 0) - 0.18 * fall,
    );
    jaw.rotation.x = 0.2 + 0.05 * breath + 0.44 * Math.max(windup * 0.7, tongueLash) + 0.28 * recoil + 0.3 * fall;

    // Articulated 3-segment purple tongue: coiled & undulating in Idle/Walk, whips straight forward in Attack, limp in Death!
    const tWave1 = idle || walk ? Math.sin(cyc) : 0;
    const tWave2 = idle || walk ? Math.cos(cyc * 2) : 0;
    tongue0.rotation.set(
      0.44 - 1.25 * tongueLash + 0.1 * tWave1 + 0.22 * recoil + 0.25 * fall,
      0.24 * tWave1 - 0.12 * tongueLash,
      0.08 * tWave2,
    );
    tongue1.rotation.set(
      0.52 - 0.79 * tongueLash + 0.14 * tWave2 + 0.18 * fall,
      -0.32 * tWave1 + 0.18 * tWave2,
      0.1 * tWave1,
    );
    tongue2.rotation.set(
      0.36 - 0.44 * tongueLash - 0.18 * tWave1 + 0.12 * fall,
      0.38 * tWave2,
      -0.12 * tWave1,
    );

    // Heavy bony slam arms
    const rWalk = walk ? Math.sin(cyc) : 0;
    arms.R.shoulder.rotation.set(
      -0.36 + 0.05 * breath + 0.42 * rWalk - 1.54 * windup - 1.3 * slam + 0.4 * recoil + 0.42 * fall,
      -0.14 - 0.48 * windup + 0.52 * slam + 0.14 * fall,
      -0.18 - 0.56 * windup + 0.2 * slam - 0.32 * recoil - 0.88 * fall,
    );
    arms.R.elbow.rotation.set(
      -0.64 - 0.05 * breath - 0.18 * Math.max(0, rWalk) - 0.34 * windup + 0.56 * slam - 0.2 * recoil + 0.5 * fall,
      0,
      0,
    );
    arms.R.hand.rotation.set(0.16 - 0.3 * windup + 0.44 * slam, 0, 0);

    const lWalk = walk ? -Math.sin(cyc) : 0;
    arms.L.shoulder.rotation.set(
      -0.44 - 0.05 * breath + 0.42 * lWalk + 0.34 * windup - 0.48 * slam + 0.36 * recoil + 0.4 * fall,
      0.16 + 0.22 * windup - 0.24 * slam - 0.14 * fall,
      0.22 + 0.2 * windup + 0.16 * slam + 0.36 * recoil + 0.9 * fall,
    );
    arms.L.elbow.rotation.set(-0.72 - 0.16 * Math.max(0, lWalk) - 0.16 * windup + 0.24 * slam + 0.5 * fall, 0, 0);
    arms.L.hand.rotation.set(0.16 + 0.18 * slam, 0, 0);

    // Agile skeletal predator legs (30 ft. speed)
    for (const [idx, tag] of (["R", "L"] as const).entries()) {
      const s = tag === "R" ? -1 : 1;
      const g = walk ? Math.sin(cyc + idx * Math.PI) : 0;
      const lift = walk ? Math.max(0, Math.cos(cyc + idx * Math.PI)) : 0;
      const step = tag === "L" ? 0.3 * slam - 0.12 * windup : -0.22 * slam + 0.14 * windup;
      legs[tag].hip.rotation.set(
        -0.2 - 0.48 * g - step + 0.14 * recoil + 0.14 * fall,
        s * 0.1,
        s * 0.08 + s * 0.12 * fall,
      );
      legs[tag].knee.rotation.set(
        0.3 + 0.54 * lift + (tag === "L" ? 0.18 * slam : 0.1 * windup) + 0.32 * crumble - 0.18 * fall,
        0,
        0,
      );
      legs[tag].foot.rotation.set(-0.1 + 0.16 * g - 0.18 * lift + 0.44 * fall, 0, -s * 0.05);
    }
  };

  const clips = bakeCharacterClips(root, core, animated, pose, {
    Idle: 2.3,
    Walk: 0.98,
    Attack: 1.08,
    Hit: 0.48,
    Death: 1.38,
  });

  return { root, clips, strikeNodeName: "Strike_Tip" };
}
