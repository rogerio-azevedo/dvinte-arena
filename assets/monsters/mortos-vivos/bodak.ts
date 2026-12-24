// Bodak (bodak) — Medium 1x1 stylized KayKit-inspired low-poly miniature.
// Hairless emaciated abyssal-undead husk with slate-lavender corpse skin, exposed bone ridges,
// stylized deformed face with deep obsidian eye sockets and discreet luminous pupils,
// erratic uncanny posture/stride, and sudden unarmed slam (NO automated death-gaze beam).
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
  plate,
  rod,
  smooth01,
  tube,
  type BakedModelResult,
} from "./lib";

export function buildBodak(): BakedModelResult {
  const skinMain = mat("Pele cinza-violácea", 0x7b778a, { roughness: 0.84 });
  const skinPale = mat("Osso sob pele", 0xa19db2, { roughness: 0.82 });
  const skinHollow = mat("Sombra cadavérica", 0x4b4759, { roughness: 0.9 });
  const ragMat = mat("Farrapos carvão", 0x25232d, { roughness: 0.95 });
  const voidEye = mat("Cavidade ocular", 0x0d0b14, { roughness: 0.96 });
  // Discreet dark-luminous eyes (visual anatomy only — Death gaze is not automated in the engine)
  const pupilGlow = glowMat("Brilho ocular discreto", 0xc2a6ff, 0x7b56cc, 0.78);
  const mouthDark = mat("Fenda bucal", 0x1a1622, { roughness: 0.95 });

  const root = new T.Group();
  root.name = "Root";

  const core = grp(root, "Bodak_Core", [0, 0.68, 0]);
  const spine = grp(core, "Bodak_Spine", [0, 0.14, 0.0]);
  const chest = grp(spine, "Bodak_Chest", [0, 0.16, 0.02]);
  const head = grp(chest, "Bodak_Head", [0, 0.32, 0.05]);
  const jaw = grp(head, "Bodak_Jaw", [0, -0.072, 0.045]);

  // === GAUNT PELVIS & MINIMAL CHARCOAL LOIN-TATTERS ===
  loft(
    core,
    "Quadril_Bodak",
    [
      { center: [0, -0.05, 0], rx: 0.132, ry: 0.105 },
      { center: [0, 0.05, 0], rx: 0.142, ry: 0.112 },
      { center: [0, 0.14, 0], rx: 0.108, ry: 0.088 },
    ],
    skinHollow,
    10,
  );
  // Minimal tattered loin strips leaving emaciated limbs bare
  plate(
    core,
    "Farrapo_Frente",
    [
      [-0.075, 0.08],
      [0.075, 0.08],
      [0.06, -0.2],
      [0.015, -0.25],
      [-0.03, -0.18],
      [-0.07, -0.23],
    ],
    0.014,
    ragMat,
    [0, 0.02, 0.115],
    [0.14, 0, 0],
    0.003,
  );
  plate(
    core,
    "Farrapo_Tras",
    [
      [-0.095, 0.08],
      [0.095, 0.08],
      [0.085, -0.22],
      [-0.085, -0.22],
    ],
    0.014,
    ragMat,
    [0, 0.02, -0.108],
    [-0.14, 0, 0],
    0.003,
  );

  // === HOLLOW ABDOMEN, EXPOSED RIBCAGE RIDGES & VERTEBRAL SPINE ===
  loft(
    spine,
    "Ventre_Esquio",
    [
      { center: [0, -0.02, 0], rx: 0.106, ry: 0.085 },
      { center: [0, 0.08, -0.01], rx: 0.098, ry: 0.078 },
      { center: [0, 0.17, 0.01], rx: 0.125, ry: 0.096 },
    ],
    skinHollow,
    10,
  );
  loft(
    chest,
    "Torax_Bodak",
    [
      { center: [0, -0.02, 0], rx: 0.125, ry: 0.098 },
      { center: [0, 0.11, 0.015], rx: 0.175, ry: 0.128, ridge: 0.03 },
      { center: [0, 0.22, 0.01], rx: 0.195, ry: 0.132, ridge: 0.04 },
      { center: [0, 0.29, 0.01], rx: 0.112, ry: 0.09 },
    ],
    skinMain,
    11,
  );
  // Protruding gaunt rib contours & sharp clavicles under stretched skin
  for (let ri = 0; ri < 3; ri++) {
    const ry = 0.06 + ri * 0.062;
    const rx = 0.148 + ri * 0.015;
    for (const s of [-1, 1]) {
      tube(
        chest,
        `Costela_Pele_${s}_${ri}`,
        [
          [s * 0.03, ry, 0.118],
          [s * rx, ry + 0.01, 0.04],
          [s * (rx * 0.65), ry + 0.015, -0.09],
        ],
        [0.015, 0.018, 0.014],
        skinPale,
        5,
        5,
      );
    }
  }
  for (const s of [-1, 1]) {
    rod(chest, `Clavicula_${s}`, [0, 0.245, 0.09], [s * 0.185, 0.255, 0.02], 0.02, 0.018, skinPale, 6);
  }
  // Sharp protruding spine vertebrae along back
  for (let vi = 0; vi < 5; vi++) {
    ell(
      chest,
      `Vertebra_Bodak_${vi}`,
      [0, 0.02 + vi * 0.062, -0.115 - (vi === 2 ? 0.018 : 0)],
      [0.024, 0.022, 0.032],
      skinPale,
      6,
    );
  }
  // Thin craned neck
  rod(chest, "Pescoco_Bodak", [0, 0.27, 0.015], [0, 0.355, 0.05], 0.054, 0.048, skinHollow, 8);

  // === HAIRLESS DEFORMED STYLIZED HEAD, HOLLOW OBSIDIAN EYES & CROOKED JAW ===
  // Elongated hairless cranium with stark hollowed cheekbones (zero hair!)
  loft(
    head,
    "Cranio_Deformado",
    [
      { center: [0, -0.04, 0.0], rx: 0.088, ry: 0.095 },
      { center: [0.005, 0.055, 0.008], rx: 0.125, ry: 0.132 },
      { center: [-0.004, 0.145, -0.006], rx: 0.138, ry: 0.145 },
      { center: [0, 0.215, -0.022], rx: 0.102, ry: 0.108 },
    ],
    skinMain,
    11,
  );
  // Gaunt furrowed brow & sunken cheekbones
  ell(head, "Arco_Testa", [0, 0.125, 0.105], [0.116, 0.03, 0.05], skinPale, 8, [0.18, 0, 0]);
  for (const s of [-1, 1]) {
    ell(head, `Maca_Rosto_${s}`, [s * 0.086, 0.042, 0.095], [0.042, 0.034, 0.042], skinPale, 7);
    // Deep oversized obsidian void sockets + discreet pale-violet pinpoint pupils
    ell(head, `Orbita_Vazia_${s}`, [s * 0.052, 0.082, 0.114], [0.044, 0.036, 0.028], voidEye, 8);
    ell(head, `Pupila_Bodak_${s}`, [s * 0.052, 0.082, 0.136], [0.015, 0.015, 0.01], pupilGlow, 7);
  }
  // Pinched sunken nasal slit
  box(head, "Fenda_Nasal", [0, 0.045, 0.128], [0.018, 0.032, 0.018], voidEye);
  // Slightly skewed gaunt lower jaw & crooked grimace
  ell(jaw, "Mandibula_Torta", [0.006, -0.012, 0.042], [0.072, 0.052, 0.074], skinHollow, 8, [0, 0, 0.08]);
  box(jaw, "Boca_Torta", [0.006, 0.024, 0.092], [0.068, 0.026, 0.024], mouthDark, [0, 0, 0.08]);

  // === ELONGATED SPINDLY BONY ARMS & LONG-FINGERED HANDS ===
  const arms: Record<"L" | "R", { shoulder: T.Group; elbow: T.Group; hand: T.Group }> = {} as never;
  for (const s of [-1, 1]) {
    const tag = s === -1 ? "R" : "L";
    // Slightly asymmetrical hunched shoulder heights for uncanny silhouette!
    const yOff = tag === "L" ? 0.255 : 0.23;
    const shoulder = grp(chest, `Bodak_Shoulder_${tag}`, [s * 0.22, yOff, 0.015]);
    const elbow = grp(shoulder, `Bodak_Elbow_${tag}`, [s * 0.02, -0.275, -0.01]);
    const hand = grp(elbow, `Bodak_Hand_${tag}`, [0, -0.285, 0.02]);

    ell(shoulder, `Ombro_Bodak_${tag}`, [0, 0, 0], [0.062, 0.058, 0.06], skinPale, 8);
    rod(shoulder, `Braco_Bodak_${tag}`, [0, -0.01, 0], [s * 0.02, -0.27, -0.01], 0.046, 0.038, skinMain, 7);
    ell(elbow, `Cotovelo_Bodak_${tag}`, [0, 0, 0], [0.048, 0.046, 0.048], skinPale, 7);
    rod(elbow, `Antebraco_Bodak_${tag}`, [0, 0, 0], [0, -0.28, 0.02], 0.04, 0.035, skinHollow, 7);

    // Elongated knobby corpse hand for slamming (`slam`, 1d8)
    ell(hand, `Mao_Bodak_${tag}`, [0, -0.052, 0.02], [0.052, 0.068, 0.048], skinPale, 8);
    for (let fi = 0; fi < 3; fi++) {
      const fx = (fi - 1) * 0.028;
      tube(
        hand,
        `Dedo_Bodak_${tag}_${fi}`,
        [
          [fx, -0.088, 0.042],
          [fx * 1.12, -0.155, 0.088],
          [fx * 1.05, -0.21, 0.085],
        ],
        [0.013, 0.01, 0.004],
        skinHollow,
        5,
        5,
      );
    }

    arms[tag] = { shoulder, elbow, hand };
  }

  grp(arms.R.hand, "Strike_Tip", [0, -0.15, 0.11]);

  // === GAUNT ELONGATED LEGS & BONY FEET ===
  const legs: Record<"L" | "R", { hip: T.Group; knee: T.Group; foot: T.Group }> = {} as never;
  for (const s of [-1, 1]) {
    const tag = s === -1 ? "R" : "L";
    const hip = grp(core, `Bodak_Hip_${tag}`, [s * 0.1, -0.03, 0]);
    const knee = grp(hip, `Bodak_Knee_${tag}`, [0, -0.32, 0.03]);
    const foot = grp(knee, `Bodak_Foot_${tag}`, [0, -0.315, -0.02]);

    rod(hip, `Coxa_Bodak_${tag}`, [0, 0, 0], [0, -0.315, 0.03], 0.064, 0.048, skinMain, 8);
    ell(knee, `Joelho_Bodak_${tag}`, [0, 0, 0.012], [0.054, 0.052, 0.056], skinPale, 8);
    rod(knee, `Canela_Bodak_${tag}`, [0, 0, 0], [0, -0.31, -0.02], 0.048, 0.038, skinHollow, 8);
    ell(foot, `Pe_Bodak_${tag}`, [0, -0.02, 0.055], [0.062, 0.034, 0.12], skinMain, 8);

    legs[tag] = { hip, knee, foot };
  }

  const animated: T.Object3D[] = [
    core,
    spine,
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

    // Cyclic multi-harmonic erratic shudder (returns identically to u=0 at u=1!)
    const breath = idle ? Math.sin(cyc) : 0;
    const twitch = idle ? Math.sin(cyc) * 0.5 + Math.sin(cyc * 3) * 0.35 : 0;
    const lurch = walk ? Math.sin(cyc) * 0.7 + Math.sin(cyc * 2) * 0.3 : 0;

    const windup = atk ? env(u, [[0, 0], [0.27, 1], [0.43, 0], [1, 0]]) : 0;
    const slam = atk ? env(u, [[0, 0], [0.28, 0], [0.44, 1], [0.64, 0.44], [1, 0]]) : 0;
    const recoil = hit ? env(u, [[0, 0], [0.26, 1], [0.6, 0.36], [1, 0]]) : 0;
    const fold = death ? env(u, [[0, 0], [0.26, 1], [0.56, 0], [1, 0]]) : 0;
    const fall = death ? smooth01((u - 0.12) / 0.8) : 0;

    core.position.y +=
      (walk ? 0.036 * Math.abs(Math.sin(cyc)) : 0.014 * breath) -
      0.055 * windup -
      0.04 * slam -
      0.04 * recoil -
      0.16 * fold -
      0.58 * fall;
    core.position.z += -0.11 * windup + 0.3 * slam - 0.1 * recoil + 0.16 * fall;
    core.rotation.set(
      0.08 - 0.16 * windup + 0.24 * slam - 0.2 * recoil + 0.18 * fold + 1.44 * fall,
      -0.46 * windup + 0.5 * slam + (walk ? 0.14 * lurch : 0.06 * twitch) + 0.18 * recoil + 0.14 * fall,
      (walk ? 0.11 * lurch : 0.05 * twitch) + 0.18 * fall + 0.12 * recoil,
    );

    spine.rotation.set(0.12 + 0.03 * breath - 0.12 * windup + 0.18 * slam - 0.1 * fall, 0, -0.06 + 0.04 * twitch);
    chest.rotation.set(
      0.14 + 0.03 * breath - 0.22 * windup + 0.26 * slam - 0.22 * recoil - 0.12 * fall,
      -0.44 * windup + 0.48 * slam + (walk ? -0.1 * Math.sin(cyc) : 0),
      0.08 + 0.05 * twitch - 0.08 * windup + 0.08 * slam,
    );

    // Uncanny canted hairless head with sudden subtle twitches
    head.rotation.set(
      -0.18 - 0.04 * breath - 0.14 * windup + 0.18 * slam - 0.28 * recoil - 0.24 * fall,
      0.18 * twitch + 0.26 * windup - 0.24 * slam + 0.2 * recoil + 0.65 * fall,
      -0.16 + 0.12 * twitch + (walk ? 0.14 * Math.sin(cyc * 2) : 0) - 0.22 * fall,
    );
    jaw.rotation.x = 0.08 + 0.34 * Math.max(windup * 0.7, slam) + 0.26 * recoil + 0.24 * fall;

    // Elongated arms hang eerily in Idle, snap sharply forward in whipping unarmed slam
    const rWalk = walk ? Math.sin(cyc) : 0;
    arms.R.shoulder.rotation.set(
      -0.28 + 0.05 * twitch + 0.38 * rWalk - 1.56 * windup - 1.32 * slam + 0.4 * recoil + 0.42 * fall,
      -0.14 - 0.48 * windup + 0.5 * slam + 0.14 * fall,
      -0.14 - 0.56 * windup + 0.2 * slam - 0.3 * recoil - 0.88 * fall,
    );
    arms.R.elbow.rotation.set(
      -0.56 - 0.06 * twitch - 0.18 * Math.max(0, rWalk) - 0.34 * windup + 0.54 * slam - 0.2 * recoil + 0.48 * fall,
      0,
      0,
    );
    arms.R.hand.rotation.set(0.18 - 0.28 * windup + 0.44 * slam, 0, 0);

    const lWalk = walk ? -Math.sin(cyc) : 0;
    arms.L.shoulder.rotation.set(
      -0.42 - 0.06 * twitch + 0.36 * lWalk + 0.34 * windup - 0.46 * slam + 0.36 * recoil + 0.4 * fall,
      0.16 + 0.24 * windup - 0.24 * slam - 0.14 * fall,
      0.22 + 0.2 * windup + 0.16 * slam + 0.34 * recoil + 0.92 * fall,
    );
    arms.L.elbow.rotation.set(-0.68 - 0.15 * Math.max(0, lWalk) - 0.16 * windup + 0.22 * slam + 0.48 * fall, 0, 0);
    arms.L.hand.rotation.set(0.16 + 0.18 * slam, 0, 0);

    // Uneven erratic stalking gait (20 ft. speed)
    for (const [idx, tag] of (["R", "L"] as const).entries()) {
      const s = tag === "R" ? -1 : 1;
      const g = walk ? Math.sin(cyc + idx * Math.PI) : 0;
      const lift = walk ? Math.max(0, Math.cos(cyc + idx * Math.PI)) : 0;
      const step = tag === "L" ? 0.28 * slam - 0.12 * windup : -0.22 * slam + 0.14 * windup;
      legs[tag].hip.rotation.set(
        -0.16 - 0.42 * g - step + 0.14 * recoil + 0.14 * fall,
        s * 0.1,
        s * 0.06 + s * 0.12 * fall,
      );
      legs[tag].knee.rotation.set(
        0.24 + 0.48 * lift + (tag === "L" ? 0.16 * slam : 0.1 * windup) + 0.32 * fold - 0.14 * fall,
        0,
        0,
      );
      legs[tag].foot.rotation.set(-0.08 + 0.14 * g - 0.16 * lift + 0.44 * fall, 0, -s * 0.05);
    }
  };

  const clips = bakeCharacterClips(root, core, animated, pose, {
    Idle: 2.4,
    Walk: 1.14,
    Attack: 1.08,
    Hit: 0.48,
    Death: 1.38,
  });

  return { root, clips, strikeNodeName: "Strike_Tip" };
}
