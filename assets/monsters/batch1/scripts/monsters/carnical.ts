import * as THREE from "three";
import {
  cloneClip,
  enforceZeroRootDrift,
  modifyBonePosition,
  modifyBoneRotation,
} from "../lib/clips";
import { makeMat } from "../lib/materials";
import { attachWorldAlignedGroup, createKaykitMediumRig, getBone } from "../lib/rig";
import {
  addMesh,
  extrudeContour,
  limbLoft,
  loftGeometry,
  prim,
  taperedTubeGeometry,
} from "../lib/sculpt";
import type { BuiltMonster } from "./hobgoblin-capataz";

function buildClawedHand(
  handBone: THREE.Object3D,
  side: "l" | "r",
  mats: {
    skin: THREE.Material;
    skinShade: THREE.Material;
    claw: THREE.Material;
    clawTip: THREE.Material;
  },
): void {
  const isLeft = side === "l";
  const sign = isLeft ? 1 : -1;

  // Palma esguia e orgânica esculpida em loft
  addMesh(
    handBone,
    `Palma_${side}`,
    loftGeometry(
      [
        { center: [0, 0.0, -0.005], rx: 0.056, ry: 0.042 },
        { center: [0, 0.06, -0.015], rx: 0.068, ry: 0.046 },
        { center: [0, 0.12, -0.025], rx: 0.062, ry: 0.036 },
      ],
      12,
      "y",
    ),
    mats.skin,
  );
  // Nós ossudos na base dos dedos
  for (let k = -1; k <= 1; k++) {
    addMesh(handBone, `No_Dedo_${side}_${k + 2}`, prim.sphere(0.022, 8), mats.skinShade, [k * 0.032, 0.115, -0.01]);
  }

  // 4 garras longas e curvas (osso gasto e queratina escura — sem sangue/gore)
  const fingerXs = [-0.046, -0.016, 0.016, 0.046];
  const fingerLens = [0.215, 0.265, 0.25, 0.195];
  fingerXs.forEach((fx, idx) => {
    const len = fingerLens[idx];
    const clawGeo = taperedTubeGeometry(
      [
        [fx, 0.108, -0.02],
        [fx * 1.12, 0.108 + len * 0.45, -0.058],
        [fx * 1.18, 0.108 + len * 0.8, -0.115],
        [fx * 1.14, 0.108 + len, -0.165],
      ],
      [0.02, 0.016, 0.011, 0.003],
      10,
      8,
    );
    addMesh(handBone, `Garra_${side}_${idx + 1}`, clawGeo, idx % 2 === 0 ? mats.claw : mats.clawTip);
  });

  // Polegar com garra curva
  const thumbGeo = taperedTubeGeometry(
    [
      [sign * 0.052, 0.042, -0.024],
      [sign * 0.095, 0.088, -0.068],
      [sign * 0.082, 0.148, -0.118],
    ],
    [0.018, 0.014, 0.004],
    8,
    7,
  );
  addMesh(handBone, `Garra_Polegar_${side}`, thumbGeo, mats.claw);
}

function buildCarnicalBody(rig: THREE.Group): void {
  // Paleta de cripta fria/ressecada coesa e estilizada (ZERO gore / ZERO sangue!)
  const skin = makeMat("Pele cadavérica", 0x7c8c78, { rough: 0.87 });
  const skinShade = makeMat("Sombra cadavérica", 0x526050, { rough: 0.89 });
  const skinRidge = makeMat("Realce ossudo", 0x98a891, { rough: 0.85 });
  const socket = makeMat("Órbita profunda", 0x181d19, { rough: 0.92 });
  const eyeGlow = makeMat("Olho espectral", 0xc0f074, {
    rough: 0.34,
    emissive: 0x6ba828,
    emissiveIntensity: 0.7,
  });
  const tooth = makeMat("Dente marfim", 0xd8ceb0, { rough: 0.8 });
  const claw = makeMat("Garra córnea", 0xc2b695, { rough: 0.7 });
  const clawTip = makeMat("Ponta da garra", 0x5d5548, { rough: 0.66 });
  const shroud = makeMat("Sudário de cripta", 0x42384e, { rough: 0.89 });
  const shroudDark = makeMat("Sudário gasto", 0x292233, { rough: 0.91 });
  const wrap = makeMat("Faixa de linho", 0x93876c, { rough: 0.89 });
  const hair = makeMat("Cabelo ralo", 0x2d302e, { rough: 0.92 });
  const iron = makeMat("Grilhão oxidado", 0x4a4f54, { rough: 0.58, metal: 0.45 });

  // === HIPS (quadril magro, corda de linho e sudário rasgado assimétrico) ===
  const hips = getBone(rig, "hips");
  addMesh(
    hips,
    "Quadril_Esguio",
    loftGeometry(
      [
        { center: [0, -0.04, 0], rx: 0.195, ry: 0.138 },
        { center: [0, 0.09, 0], rx: 0.222, ry: 0.152 },
        { center: [0, 0.21, 0], rx: 0.192, ry: 0.135 },
      ],
      14,
      "y",
    ),
    shroudDark,
  );
  addMesh(hips, "Faixa_Cintura", prim.torus(0.188, 0.025, 6, 16), wrap, [0, 0.192, 0.005], [Math.PI / 2, 0, 0.07], [1.14, 0.82, 1]);

  const frontShroud: Array<[number, number]> = [
    [-0.15, 0.16],
    [0.15, 0.16],
    [0.17, -0.06],
    [0.1, -0.25],
    [0.02, -0.14],
    [-0.05, -0.28],
    [-0.13, -0.14],
    [-0.17, -0.22],
  ];
  addMesh(hips, "Sudario_Frontal", extrudeContour(frontShroud, 0.02, 0.004, 0.004, 1), shroud, [0, 0.02, 0.15], [0.12, 0, 0]);
  addMesh(hips, "Sudario_Traseiro", extrudeContour(frontShroud, 0.02, 0.004, 0.004, 1), shroudDark, [0, 0.03, -0.142], [-0.14, 0, 0.05]);
  for (const sign of [-1, 1]) {
    const strip: Array<[number, number]> = [
      [-0.085, 0.12], [0.085, 0.12], [0.1, -0.19], [0.02, -0.11], [-0.075, -0.22],
    ];
    addMesh(hips, `Tira_Lateral_${sign > 0 ? "L" : "R"}`, extrudeContour(strip, 0.018, 0.003, 0.003, 1), shroud, [sign * 0.205, 0.04, 0.01], [0, Math.PI / 2, -sign * 0.18]);
  }

  // === SPINE (abdômen escavado e vértebras sutis) ===
  const spine = getBone(rig, "spine");
  addMesh(
    spine,
    "Abdomen_Escavado",
    loftGeometry(
      [
        { center: [0, -0.02, 0], rx: 0.18, ry: 0.128 },
        { center: [0, 0.15, -0.012], rx: 0.165, ry: 0.115 },
        { center: [0, 0.34, 0.005], rx: 0.215, ry: 0.145 },
      ],
      14,
      "y",
    ),
    skinShade,
  );
  for (let i = 0; i < 3; i++) {
    addMesh(spine, `Vertebra_Lombar_${i + 1}`, prim.sphere(0.034, 8), skinRidge, [0, 0.08 + i * 0.095, -0.125], [0, 0, 0], [0.75, 0.85, 1.1]);
  }

  // === CHEST (caixa torácica ressecada com relevo sutil de costelas + gola/xale rasgado de cripta) ===
  const chest = getBone(rig, "chest");
  addMesh(
    chest,
    "Torax_Ressecado",
    loftGeometry(
      [
        { center: [0, -0.1, 0.0], rx: 0.205, ry: 0.142 },
        { center: [0, 0.045, 0.015], rx: 0.265, ry: 0.172 },
        { center: [0, 0.168, 0.01], rx: 0.252, ry: 0.156 },
        { center: [0, 0.245, -0.008], rx: 0.158, ry: 0.12 },
      ],
      16,
      "y",
    ),
    skin,
  );

  // Costelas discretamente sugeridas sob a pele ressecada (sem parecer esqueleto branco solto!)
  for (let r = 0; r < 4; r++) {
    const ry = -0.04 + r * 0.054;
    const rad = 0.205 + r * 0.01;
    addMesh(
      chest,
      `Costela_Sugerida_${r + 1}`,
      prim.torus(rad, 0.013, 6, 16),
      skinRidge,
      [0, ry, 0.015],
      [Math.PI / 2 + 0.12, 0, 0],
      [1.06, 0.72, 1],
    );
  }
  addMesh(chest, "Esterno", prim.capsule(0.022, 0.16), skinRidge, [0, 0.06, 0.165]);
  for (const sign of [-1, 1]) {
    addMesh(chest, `Clavicula_${sign > 0 ? "L" : "R"}`, prim.capsule(0.022, 0.155), skinRidge, [sign * 0.115, 0.188, 0.105], [0.08, 0, sign * 1.35]);
  }
  for (let i = 0; i < 4; i++) {
    addMesh(chest, `Vertebra_Dorsal_${i + 1}`, prim.sphere(0.036, 8), skinRidge, [0, -0.02 + i * 0.08, -0.162], [0, 0, 0], [0.75, 0.85, 1.25]);
  }

  // Gola funerária rasgada e manto curto esfarrapado envolvendo ombros e costas
  addMesh(
    chest,
    "Gola_Sudario",
    prim.torus(0.185, 0.042, 8, 16),
    shroud,
    [0, 0.205, 0.005],
    [Math.PI / 2 + 0.18, 0, 0],
    [1.15, 0.92, 0.85],
  );
  const backShroud: Array<[number, number]> = [
    [-0.22, 0.16], [0.2, 0.15], [0.22, -0.08], [0.1, -0.2], [-0.03, -0.12], [-0.14, -0.22], [-0.23, -0.12],
  ];
  addMesh(chest, "Manto_Rasgado", extrudeContour(backShroud, 0.02, 0.004, 0.004, 1), shroud, [0, 0.04, -0.175], [0.34, 0, 0.04]);

  // Pescoço fino e projetado para frente
  addMesh(chest, "Pescoco_Esguio", prim.cyl(0.095, 0.118, 0.165, 12), skinShade, [0, 0.255, 0.025], [0.2, 0, 0]);

  // === HEAD (rosto orgânico cadavérico esculpido em estilo KayKit, crânio baixo e anguloso) ===
  const head = getBone(rig, "head");
  addMesh(
    head,
    "Cranio_Carnical",
    loftGeometry(
      [
        { center: [0, -0.01, 0.025], rx: 0.112, ry: 0.12 },
        { center: [0, 0.068, 0.032], rx: 0.142, ry: 0.155 },
        { center: [0, 0.152, 0.01], rx: 0.162, ry: 0.168 },
        { center: [0, 0.225, -0.012], rx: 0.144, ry: 0.152 },
        { center: [0, 0.272, -0.02], rx: 0.088, ry: 0.095 },
      ],
      16,
      "y",
    ),
    skin,
  );
  // Focinho/maxilar estreito orgânico + queixo afilado (loft contínuo, não caixa!)
  addMesh(
    head,
    "Maxilar_Esguio",
    loftGeometry(
      [
        { center: [0, -0.02, 0.095], rx: 0.082, ry: 0.08 },
        { center: [0, 0.032, 0.115], rx: 0.104, ry: 0.092 },
        { center: [0, 0.082, 0.102], rx: 0.114, ry: 0.088 },
      ],
      14,
      "y",
    ),
    skin,
  );
  // Maçãs do rosto magras e angulosas + órbitas fundas
  for (const sign of [-1, 1]) {
    const tag = sign > 0 ? "L" : "R";
    addMesh(head, `Maca_Rosto_${tag}`, prim.sphere(0.048, 10), skin, [sign * 0.092, 0.092, 0.112], [0, sign * 0.3, 0], [0.85, 0.65, 0.72]);
    addMesh(head, `Fossa_Bochecha_${tag}`, prim.sphere(0.038, 8), skinShade, [sign * 0.088, 0.052, 0.108], [0, 0, 0], [0.7, 0.85, 0.8]);
    addMesh(head, `Arcada_${tag}`, prim.capsule(0.02, 0.064), skinShade, [sign * 0.064, 0.16, 0.154], [0.08, -sign * 0.15, sign * 1.28]);
    addMesh(head, `Orbita_${tag}`, prim.sphere(0.045, 10), socket, [sign * 0.058, 0.124, 0.148], [0, 0, -sign * 0.14], [1.08, 0.84, 0.5]);
    addMesh(head, `Olho_Espectral_${tag}`, prim.sphere(0.022, 10), eyeGlow, [sign * 0.058, 0.124, 0.174], [0, 0, 0], [1.02, 0.9, 0.65]);
  }

  // Nariz escavado sutil
  addMesh(head, "Ponte_Nasal", prim.capsule(0.018, 0.048), skinRidge, [0, 0.108, 0.175], [0.22, 0, 0]);
  addMesh(head, "Fossa_Nasal_L", prim.sphere(0.014, 8), socket, [0.017, 0.082, 0.19]);
  addMesh(head, "Fossa_Nasal_R", prim.sphere(0.014, 8), socket, [-0.017, 0.082, 0.19]);

  // Boca cadavérica com dentes pontudos em marfim (zero sangue)
  addMesh(head, "Cavidade_Boca", prim.sphere(0.068, 10), socket, [0, 0.032, 0.155], [0, 0, 0], [1.22, 0.38, 0.65]);
  for (let t = -2; t <= 2; t++) {
    const h = Math.abs(t) === 2 ? 0.042 : 0.028;
    addMesh(head, `Dente_Sup_${t + 3}`, prim.cone(0.011, h, 6), tooth, [t * 0.026, 0.044, 0.192], [Math.PI, 0, 0]);
    addMesh(head, `Dente_Inf_${t + 3}`, prim.cone(0.01, h * 0.85, 6), tooth, [t * 0.024, 0.018, 0.188]);
  }

  // Orelhas gastas pontudas e mechas de cabelo fino escorrido atrás
  for (const sign of [-1, 1]) {
    const ear = taperedTubeGeometry(
      [
        [sign * 0.15, 0.12, 0.005],
        [sign * 0.22, 0.14, -0.028],
        [sign * 0.275, 0.16, -0.065],
      ],
      [0.036, 0.026, 0.006],
      8,
      7,
      0.5,
    );
    addMesh(head, `Orelha_${sign > 0 ? "L" : "R"}`, ear, skinShade);
  }
  for (let i = 0; i < 8; i++) {
    const ang = -0.82 + i * 0.235;
    const strand = taperedTubeGeometry(
      [
        [Math.sin(ang) * 0.095, 0.262, 0.045 - Math.abs(ang) * 0.04],
        [Math.sin(ang) * 0.152, 0.215, -0.105],
        [Math.sin(ang) * 0.158, 0.08, -0.185],
      ],
      [0.028, 0.022, 0.006],
      8,
      6,
    );
    addMesh(head, `Mecha_Cabelo_${i + 1}`, strand, hair);
  }
  // Mechas esfarrapadas caídas nas têmporas (quebram silhueta lisa da testa)
  for (const sign of [-1, 1]) {
    const temple = taperedTubeGeometry(
      [
        [sign * 0.06, 0.258, 0.075],
        [sign * 0.135, 0.21, 0.09],
        [sign * 0.155, 0.125, 0.065],
      ],
      [0.024, 0.018, 0.006],
      7,
      6,
    );
    addMesh(head, `Mecha_Tempora_${sign > 0 ? "L" : "R"}`, temple, hair);
  }

  // === ARMS (braços esguios e musculosos-secos, faixas ajustadas, grilhão e GARRAS LONGAS) ===
  for (const side of ["l", "r"] as const) {
    const upper = getBone(rig, `upperarm.${side}`);
    const lower = getBone(rig, `lowerarm.${side}`);
    const wrist = getBone(rig, `wrist.${side}`);
    const hand = getBone(rig, `hand.${side}`);

    addMesh(upper, `Ombro_${side}`, prim.sphere(0.094, 12), skin, [0, 0.02, 0]);
    addMesh(upper, `Braco_Esguio_${side}`, limbLoft(0.01, 0.255, 0.084, 0.076, 0.07), skin);
    addMesh(lower, `Cotovelo_${side}`, prim.sphere(0.072, 10), skinShade, [0, 0.01, 0]);
    addMesh(lower, `Antebraco_Esguio_${side}`, limbLoft(0.0, 0.265, 0.074, 0.072, 0.062), skin);

    // Ataduras de linho bem justas ao antebraço (sem folga flutuante!)
    addMesh(lower, `Atadura_Base_${side}`, prim.cyl(0.072, 0.078, 0.12, 12), wrap, [0, 0.145, 0]);
    addMesh(lower, `Dobra_Atadura_1_${side}`, prim.torus(0.075, 0.009, 6, 12), shroudDark, [0, 0.11, 0], [Math.PI / 2 + 0.08, 0, 0]);
    addMesh(lower, `Dobra_Atadura_2_${side}`, prim.torus(0.072, 0.009, 6, 12), shroudDark, [0, 0.175, 0], [Math.PI / 2 - 0.08, 0, 0]);

    // Grilhão oxidado da cripta no pulso esquerdo
    if (side === "l") {
      addMesh(lower, "Grilhao_Cripta", prim.torus(0.074, 0.018, 8, 14), iron, [0, 0.228, 0], [Math.PI / 2, 0, 0]);
      addMesh(lower, "Elo_Corrente_1", prim.torus(0.03, 0.009, 6, 10), iron, [0.078, 0.225, -0.02], [0.2, 0.8, 0]);
      addMesh(lower, "Elo_Corrente_2", prim.torus(0.028, 0.0085, 6, 10), iron, [0.115, 0.212, -0.048], [0.8, 0.2, 0.5]);
    }

    addMesh(wrist, `Pulso_${side}`, prim.sphere(0.056, 8), skinShade, [0, 0.02, 0]);
    buildClawedHand(hand, side, { skin, skinShade, claw, clawTip });
  }

  // === LEGS & BARE CLAWED FEET (pernas magras com ataduras justas e pés com garras no solo y=0) ===
  for (const side of ["l", "r"] as const) {
    const upper = getBone(rig, `upperleg.${side}`);
    const lower = getBone(rig, `lowerleg.${side}`);

    addMesh(upper, `Coxa_${side}`, limbLoft(-0.02, 0.235, 0.105, 0.095, 0.082), shroudDark);
    addMesh(lower, `Joelho_${side}`, prim.sphere(0.076, 10), skinShade, [0, 0.02, -0.015]);
    addMesh(lower, `Canela_${side}`, limbLoft(0.0, 0.165, 0.078, 0.072, 0.064), skin);
    addMesh(lower, `Atadura_Perna_${side}`, prim.cyl(0.069, 0.076, 0.088, 12), wrap, [0, 0.095, 0]);

    const foot = attachWorldAlignedGroup(rig, `foot.${side}`, `Pe_Carnical_${side}`);
    addMesh(
      foot,
      `Base_Pe_${side}`,
      loftGeometry(
        [
          { center: [0, -0.145, 0.045], rx: 0.076, ry: 0.132 },
          { center: [0, -0.09, 0.035], rx: 0.072, ry: 0.118 },
          { center: [0, -0.01, 0.01], rx: 0.066, ry: 0.075 },
        ],
        12,
        "y",
      ),
      skin,
    );
    for (let toe = -1; toe <= 1; toe++) {
      addMesh(foot, `Garra_Pe_${side}_${toe + 2}`, prim.cone(0.016, 0.075, 6), clawTip, [toe * 0.038, -0.125, 0.185], [Math.PI * 0.56, 0, 0]);
    }
  }
}

function buildCarnicalClips(
  library: Map<string, THREE.AnimationClip>,
): THREE.AnimationClip[] {
  const applyHunch = (clip: THREE.AnimationClip, intensity = 1) => {
    modifyBoneRotation(clip, "spine", (t) => [0.35 * intensity + 0.03 * Math.sin(t * Math.PI * 2), 0.06 * intensity, 0]);
    modifyBoneRotation(clip, "chest", (t) => [0.28 * intensity + 0.025 * Math.sin(t * Math.PI * 4), -0.06 * intensity, 0.04 * intensity]);
    modifyBoneRotation(clip, "head", (t) => [-0.52 * intensity, 0.08 * Math.sin(t * Math.PI * 2), 0.09 * intensity]);
    modifyBonePosition(clip, "hips", (_t, [x, y, z]) => [x, y - 0.05 * intensity, z]);
  };

  // 1. Idle_A: postura curvada predatória, garras prontas à frente
  const idle = cloneClip(library, "Idle_A", "Idle_A", { timeScale: 1.15 });
  applyHunch(idle, 1.0);
  modifyBoneRotation(idle, "upperarm.r", (t) => [0.42 + 0.06 * Math.sin(t * Math.PI * 2), -0.28, 0.16]);
  modifyBoneRotation(idle, "lowerarm.r", () => [0.64, 0, -0.22]);
  modifyBoneRotation(idle, "upperarm.l", (t) => [0.48 - 0.06 * Math.sin(t * Math.PI * 2), 0.3, -0.18]);
  modifyBoneRotation(idle, "lowerarm.l", () => [0.68, 0, 0.24]);
  enforceZeroRootDrift(idle);

  // 2. Walking_A: caminhada irregular / trôpega com assimetria de passo
  const walk = cloneClip(library, "Walking_C", "Walking_A", { timeScale: 0.86 });
  applyHunch(walk, 1.06);
  modifyBoneRotation(walk, "hips", (t) => [0.07, 0.09 * Math.sin(t * Math.PI * 2), 0.1 + 0.07 * Math.sin(t * Math.PI * 2 + 0.5)]);
  modifyBoneRotation(walk, "chest", (t) => [0.08, -0.13 * Math.sin(t * Math.PI * 2), -0.12 + 0.05 * Math.cos(t * Math.PI * 2)]);
  modifyBoneRotation(walk, "upperarm.r", (t) => [0.42 + 0.18 * Math.sin(t * Math.PI * 2), -0.2, 0.12]);
  modifyBoneRotation(walk, "lowerarm.r", () => [0.64, 0, -0.18]);
  modifyBoneRotation(walk, "upperarm.l", (t) => [0.5 - 0.14 * Math.sin(t * Math.PI * 2), 0.24, -0.14]);
  modifyBoneRotation(walk, "lowerarm.l", () => [0.56, 0, 0.2]);
  enforceZeroRootDrift(walk);

  // 3. Claw_Swipe: rasgada dupla feroz com garras (cue de impacto ~520 ms)
  const attack = cloneClip(library, "Melee_Dualwield_Attack_Slice", "Claw_Swipe", { timeScale: 0.96 });
  applyHunch(attack, 0.92);
  modifyBoneRotation(attack, "chest", (t) => {
    const slash = Math.sin(Math.min(1, Math.max(0, (t - 0.24) / 0.48)) * Math.PI);
    return [0.2 * slash, 0.16 * Math.sin(t * Math.PI * 2), 0];
  });
  modifyBoneRotation(attack, "lowerarm.r", () => [0.35, 0, -0.15]);
  modifyBoneRotation(attack, "lowerarm.l", () => [0.35, 0, 0.15]);
  modifyBonePosition(attack, "hips", (t, [x, y, z]) => {
    const lunge = Math.sin(Math.min(1, Math.max(0, (t - 0.22) / 0.44)) * Math.PI);
    return [x, y, z + 0.18 * lunge];
  });
  enforceZeroRootDrift(attack, { clampXZ: 0.28 });

  // 4. Hit_A
  const hit = cloneClip(library, "Hit_A", "Hit_A");
  applyHunch(hit, 0.92);
  modifyBoneRotation(hit, "upperarm.r", () => [0.4, -0.22, 0.15]);
  modifyBoneRotation(hit, "upperarm.l", () => [0.4, 0.22, -0.15]);
  enforceZeroRootDrift(hit, { clampXZ: 0.22 });

  // 5. Death_A
  const death = cloneClip(library, "Death_A", "Death_A", { timeScale: 1.05 });
  modifyBoneRotation(death, "spine", (t) => [0.3 * (1 - t), 0, 0]);
  enforceZeroRootDrift(death, { isDeath: true });

  return [idle, walk, attack, hit, death];
}

export function buildCarnical(
  library: Map<string, THREE.AnimationClip>,
): BuiltMonster {
  const root = new THREE.Group();
  root.name = "Carnical";

  const rig = createKaykitMediumRig();
  root.add(rig);
  buildCarnicalBody(rig);

  const clips = buildCarnicalClips(library);

  return {
    id: "carnical",
    name: "Carniçal",
    fileName: "carnical.glb",
    root,
    clips,
    spec: {
      size: "medium",
      footprint: "Médio · 1×1",
      targetHeight: 0.96,
      boardScale: 1.067,
      attackClip: "Claw_Swipe",
      impactCueMs: 600,
      clips: {
        idle: "Idle_A",
        walk: "Walking_A",
        attack: "Claw_Swipe",
        hit: "Hit_A",
        death: "Death_A",
      },
      notes:
        "Cap. 4 (Cripta sem Descanso): morto-vivo curvado e esguio sem gore, com costelas sutis sob pele ressecada, gola e sudário rasgados, grilhão quebrado e garras longas. Caminhada irregular e rasgada com garras.",
    },
  };
}
