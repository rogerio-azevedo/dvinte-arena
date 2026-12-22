import * as THREE from "three";
import { addPositionTrack, addRotationTrack } from "../lib/clips";
import { makeMat } from "../lib/materials";
import { addMesh, loftGeometry, makeGroup, prim, taperedTubeGeometry } from "../lib/sculpt";
import type { BuiltMonster } from "./hobgoblin-capataz";

interface LegSpec {
  id: string;
  side: 1 | -1; // +1 = esquerda (+X), -1 = direita (-X)
  index: 1 | 2 | 3 | 4; // 1 = dianteira, 4 = traseira
  hipPos: [number, number, number];
  yaw: number; // ângulo em Y no plano XZ (em relação ao eixo radial +X*side)
  femurOut: number;
  femurUp: number;
  tibiaOut: number;
  tibiaDown: number;
  tarsusOut: number;
  group: "A" | "B"; // marcha tetrapod alternada: A=(L1,R2,L3,R4), B=(R1,L2,R3,L4)
}

const CORE_REST_Y = 0.36;

// 8 pernas articuladas com simetria anatômica (1=dianteira longa, 2-3=médias, 4=traseira longa)
function makeLegSpecs(): LegSpec[] {
  const base: Array<{
    index: 1 | 2 | 3 | 4;
    hx: number;
    hy: number;
    hz: number;
    yawDeg: number; // positivo = aponta para frente (+Z) para o lado esquerdo
    femurOut: number;
    femurUp: number;
    tibiaOut: number;
    tibiaDown: number;
    tarsusOut: number;
  }> = [
    { index: 1, hx: 0.18, hy: -0.02, hz: 0.18, yawDeg: 46, femurOut: 0.3, femurUp: 0.34, tibiaOut: 0.28, tibiaDown: 0.36, tarsusOut: 0.14 },
    { index: 2, hx: 0.21, hy: -0.02, hz: 0.06, yawDeg: 17, femurOut: 0.28, femurUp: 0.31, tibiaOut: 0.26, tibiaDown: 0.34, tarsusOut: 0.13 },
    { index: 3, hx: 0.21, hy: -0.02, hz: -0.06, yawDeg: -16, femurOut: 0.28, femurUp: 0.31, tibiaOut: 0.26, tibiaDown: 0.34, tarsusOut: 0.13 },
    { index: 4, hx: 0.18, hy: -0.02, hz: -0.17, yawDeg: -48, femurOut: 0.31, femurUp: 0.35, tibiaOut: 0.3, tibiaDown: 0.38, tarsusOut: 0.15 },
  ];

  const specs: LegSpec[] = [];
  for (const side of [1, -1] as const) {
    const sideLabel = side > 0 ? "L" : "R";
    for (const row of base) {
      const yawRad = THREE.MathUtils.degToRad(row.yawDeg);
      // Para lado esquerdo (+X), girar em -yawRad em torno de Y aponta +X para (+cos, +sin em +Z)
      // Para lado direito (-X), girar em +yawRad em torno de Y aponta -X para (-cos, +sin em +Z)
      const yaw = side > 0 ? -yawRad : yawRad;
      const isGroupA =
        (side > 0 && (row.index === 1 || row.index === 3)) ||
        (side < 0 && (row.index === 2 || row.index === 4));
      specs.push({
        id: `Leg_${sideLabel}${row.index}`,
        side,
        index: row.index,
        hipPos: [side * row.hx, row.hy, row.hz],
        yaw,
        femurOut: row.femurOut,
        femurUp: row.femurUp,
        tibiaOut: row.tibiaOut,
        tibiaDown: row.tibiaDown,
        tarsusOut: row.tarsusOut,
        group: isGroupA ? "A" : "B",
      });
    }
  }
  return specs;
}

function buildSpiderGeometry(root: THREE.Group, legs: LegSpec[]): void {
  const chitin = makeMat("Quitina obsidiana", 0x342b40, { rough: 0.56, metal: 0.18 });
  const chitinPlate = makeMat("Placa ardósia", 0x524768, { rough: 0.5, metal: 0.22 });
  const chitinShade = makeMat("Quitina sombreada", 0x1e1826, { rough: 0.7, metal: 0.12 });
  const jointMat = makeMat("Articulação quitina", 0x625374, { rough: 0.62, metal: 0.16 });
  const venomAmber = makeMat("Marcação âmbar", 0xda8b1e, { rough: 0.5, metal: 0.1 });
  const venomMoss = makeMat("Veneno musgo", 0x70ad34, {
    rough: 0.44,
    emissive: 0x355912,
    emissiveIntensity: 0.42,
  });
  const eyeRuby = makeMat("Olho rubi", 0xe6291e, {
    rough: 0.22,
    metal: 0.1,
    emissive: 0x99120c,
    emissiveIntensity: 0.65,
  });
  const fangIvory = makeMat("Presa de quitina", 0xd5c49e, { rough: 0.45, metal: 0.12 });
  const fangTip = makeMat("Ponta venenosa", 0x5c8b28, {
    rough: 0.35,
    emissive: 0x2f4d10,
    emissiveIntensity: 0.4,
  });

  // === CORE / CEFALOTÓRAX (frente +Z, erguido em y = CORE_REST_Y) ===
  const core = makeGroup(root, "Spider_Core", [0, CORE_REST_Y, 0.06]);

  addMesh(
    core,
    "Cefalotorax",
    loftGeometry(
      [
        { center: [0, 0.0, -0.24], rx: 0.14, ry: 0.11, flatBottom: 0.78 },
        { center: [0, 0.015, -0.06], rx: 0.235, ry: 0.165, flatBottom: 0.72, ridge: 0.025 },
        { center: [0, 0.02, 0.14], rx: 0.22, ry: 0.155, flatBottom: 0.75, ridge: 0.02 },
        { center: [0, -0.005, 0.28], rx: 0.145, ry: 0.115, flatBottom: 0.8 },
      ],
      14,
      "z",
    ),
    chitin,
  );
  // Carapaça dorsal chanfrada sobre o cefalotórax para leitura isométrica limpa
  addMesh(
    core,
    "Carapaca_Dorsal",
    loftGeometry(
      [
        { center: [0, 0.075, -0.19], rx: 0.105, ry: 0.06, flatBottom: 0.5 },
        { center: [0, 0.115, -0.01], rx: 0.185, ry: 0.085, flatBottom: 0.5, ridge: 0.03 },
        { center: [0, 0.105, 0.17], rx: 0.165, ry: 0.072, flatBottom: 0.5, ridge: 0.02 },
        { center: [0, 0.06, 0.27], rx: 0.095, ry: 0.045, flatBottom: 0.5 },
      ],
      12,
      "z",
    ),
    chitinPlate,
  );
  // Marcação dorsal em V âmbar no cefalotórax
  addMesh(core, "Crista_Ambar_Cefalo", prim.octa(0.055, 0), venomAmber, [0, 0.172, 0.04], [0, 0, 0], [1.1, 0.42, 2.2]);

  // 8 olhos brilhantes rubi em arco frontal (frente +Z inconfundível!)
  const eyeConfigs: Array<[number, number, number, number]> = [
    [-0.044, 0.048, 0.285, 0.032], // par principal frontal
    [0.044, 0.048, 0.285, 0.032],
    [-0.1, 0.058, 0.258, 0.023],   // par médio
    [0.1, 0.058, 0.258, 0.023],
    [-0.068, 0.098, 0.242, 0.019], // par superior interno
    [0.068, 0.098, 0.242, 0.019],
    [-0.132, 0.086, 0.215, 0.017], // par lateral externo
    [0.132, 0.086, 0.215, 0.017],
  ];
  eyeConfigs.forEach(([ex, ey, ez, er], i) => {
    addMesh(core, `Orbita_Olho_${i + 1}`, prim.sphere(er * 1.25, 8), chitinShade, [ex, ey, ez - 0.008]);
    addMesh(core, `Olho_Aranha_${i + 1}`, prim.sphere(er, 10), eyeRuby, [ex, ey, ez]);
  });

  // Quelíceras articuladas com presas curvas + pedipalpos sensoriais
  for (const side of [1, -1] as const) {
    const tag = side > 0 ? "L" : "R";
    const fangGroup = makeGroup(core, `Spider_Fang_${tag}`, [side * 0.062, -0.025, 0.275]);
    addMesh(fangGroup, `Quelicera_Base_${tag}`, prim.capsule(0.046, 0.075), chitinPlate, [0, -0.02, 0.035], [1.1, side * 0.18, 0]);
    const fangCurve = taperedTubeGeometry(
      [
        [0, -0.045, 0.075],
        [side * 0.025, -0.095, 0.115],
        [side * 0.005, -0.145, 0.092],
        [-side * 0.024, -0.165, 0.058],
      ],
      [0.028, 0.022, 0.014, 0.004],
      10,
      8,
    );
    addMesh(fangGroup, `Presa_${tag}`, fangCurve, fangIvory);
    addMesh(fangGroup, `Gota_Veneno_${tag}`, prim.sphere(0.013, 8), fangTip, [-side * 0.02, -0.16, 0.062]);

    const palp = makeGroup(core, `Spider_Palp_${tag}`, [side * 0.135, -0.02, 0.24]);
    const palpTube = taperedTubeGeometry(
      [
        [0, 0, 0],
        [side * 0.085, 0.04, 0.13],
        [side * 0.11, -0.035, 0.24],
        [side * 0.065, -0.11, 0.285],
      ],
      [0.032, 0.026, 0.022, 0.015],
      10,
      7,
    );
    addMesh(palp, `Pedipalpo_${tag}`, palpTube, jointMat);
    addMesh(palp, `Ponta_Pedipalpo_${tag}`, prim.sphere(0.022, 8), venomAmber, [side * 0.065, -0.11, 0.285]);
  }

  // === ABDÔMEN ARTICULADO (atrás do cefalotórax, com marcação dorsal de alta leitura) ===
  const abdomen = makeGroup(core, "Spider_Abdomen", [0, 0.035, -0.22]);
  addMesh(abdomen, "Pedicelo", prim.sphere(0.095, 10), chitinShade, [0, -0.01, -0.02]);
  addMesh(
    abdomen,
    "Abdomen_Corpo",
    loftGeometry(
      [
        { center: [0, 0.0, -0.04], rx: 0.115, ry: 0.1, flatBottom: 0.85 },
        { center: [0, 0.065, -0.22], rx: 0.265, ry: 0.215, flatBottom: 0.82, ridge: 0.025 },
        { center: [0, 0.085, -0.44], rx: 0.325, ry: 0.255, flatBottom: 0.8, ridge: 0.028 },
        { center: [0, 0.045, -0.66], rx: 0.25, ry: 0.195, flatBottom: 0.84, ridge: 0.015 },
        { center: [0, -0.015, -0.82], rx: 0.105, ry: 0.09, flatBottom: 0.9 },
      ],
      16,
      "z",
    ),
    chitin,
  );

  // Gomos quitinosos dorsais + padrão em ampulheta/runa âmbar e musgo
  for (let i = 0; i < 3; i++) {
    const z = -0.26 - i * 0.16;
    const rx = i === 1 ? 0.295 : 0.245;
    const ry = i === 1 ? 0.23 : 0.19;
    addMesh(
      abdomen,
      `Gomo_Abdomen_${i + 1}`,
      prim.torus(rx, 0.024, 6, 16),
      chitinPlate,
      [0, 0.065, z],
      [0.12, 0, 0],
      [1.0, ry / rx, 1.0],
    );
  }
  // Marcação dorsal em losango/ampulheta (lê perfeitamente na câmera isométrica!)
  addMesh(abdomen, "Marca_Dorsal_Frontal", prim.octa(0.118, 0), venomAmber, [0, 0.305, -0.32], [0.14, 0, 0], [1.22, 0.34, 1.48]);
  addMesh(abdomen, "Marca_Dorsal_Traseira", prim.octa(0.134, 0), venomAmber, [0, 0.285, -0.52], [-0.22, 0, 0], [1.35, 0.34, 1.62]);
  addMesh(abdomen, "Nervura_Veneno_L", prim.capsule(0.022, 0.22), venomMoss, [0.165, 0.22, -0.42], [Math.PI / 2, 0.12, 0.32]);
  addMesh(abdomen, "Nervura_Veneno_R", prim.capsule(0.022, 0.22), venomMoss, [-0.165, 0.22, -0.42], [Math.PI / 2, -0.12, -0.32]);

  // Fiandeiras traseiras
  for (const [sx, sy, sz] of [[0, -0.025, -0.84], [-0.048, -0.035, -0.82], [0.048, -0.035, -0.82]] as const) {
    addMesh(abdomen, "Fiandeira", prim.cone(0.028, 0.095, 8), chitinPlate, [sx, sy, sz], [-Math.PI / 2 - 0.15, 0, 0]);
  }

  // === 8 PERNAS ARTICULADAS EM 3 SEGMENTOS (Hip -> Knee -> Tarsus, tocando y = 0.000!) ===
  for (const leg of legs) {
    const s = leg.side;
    const hip = makeGroup(core, `${leg.id}_Hip`, leg.hipPos, [0, leg.yaw, 0]);
    const hipWorldY = CORE_REST_Y + leg.hipPos[1];
    const kneePos: [number, number, number] = [s * leg.femurOut, leg.femurUp, 0];
    const ankleLocalPos: [number, number, number] = [s * leg.tibiaOut, -leg.tibiaDown, 0];
    // Altura exata do tornozelo acima do chão (y = 0) para que a ponta da garra pouse exatamente em y = 0.000!
    const ankleWorldY = hipWorldY + leg.femurUp - leg.tibiaDown;
    const tipLocalPos: [number, number, number] = [s * leg.tarsusOut, -ankleWorldY, 0];

    // Coxa + fêmur ascendente
    addMesh(hip, `${leg.id}_Coxa`, prim.sphere(0.056, 10), jointMat);
    const femurGeo = taperedTubeGeometry(
      [
        [0, 0, 0],
        [s * leg.femurOut * 0.5, leg.femurUp * 0.58, 0],
        kneePos,
      ],
      [0.052, 0.044, 0.038],
      8,
      8,
    );
    addMesh(hip, `${leg.id}_Femur`, femurGeo, chitin);

    // Joelho + tíbia descendente com faixa âmbar de destaque
    const knee = makeGroup(hip, `${leg.id}_Knee`, kneePos);
    addMesh(knee, `${leg.id}_Patela`, prim.sphere(0.048, 10), chitinPlate);
    addMesh(knee, `${leg.id}_Espinho_Joelho`, prim.cone(0.02, 0.065, 6), venomAmber, [0, 0.042, 0], [0, 0, -s * 0.25]);
    const tibiaGeo = taperedTubeGeometry(
      [
        [0, 0, 0],
        [s * leg.tibiaOut * 0.52, -leg.tibiaDown * 0.45, 0],
        ankleLocalPos,
      ],
      [0.04, 0.033, 0.025],
      8,
      8,
    );
    addMesh(knee, `${leg.id}_Tibia`, tibiaGeo, chitinPlate);
    addMesh(
      knee,
      `${leg.id}_Anel_Ambar`,
      prim.sphere(0.037, 8),
      venomAmber,
      [s * leg.tibiaOut * 0.46, -leg.tibiaDown * 0.42, 0],
      [0, 0, 0],
      [1.0, 0.85, 1.0],
    );

    // Tarso afilado tocando exatamente o solo (y = 0.000)
    const tarsus = makeGroup(knee, `${leg.id}_Tarsus`, ankleLocalPos);
    addMesh(tarsus, `${leg.id}_Tornozelo`, prim.sphere(0.027, 8), jointMat);
    const tarsusGeo = taperedTubeGeometry(
      [
        [0, 0, 0],
        [s * leg.tarsusOut * 0.55, -ankleWorldY * 0.55, 0],
        tipLocalPos,
      ],
      [0.025, 0.017, 0.006],
      8,
      7,
    );
    addMesh(tarsus, `${leg.id}_Garra_Pata`, tarsusGeo, chitinShade);
  }
}

function sampleTimes(duration: number, steps: number): number[] {
  const out: number[] = [];
  for (let i = 0; i <= steps; i++) out.push((i / steps) * duration);
  return out;
}

function buildSpiderClips(legs: LegSpec[]): THREE.AnimationClip[] {
  const sin = Math.sin;
  const cos = Math.cos;
  const PI = Math.PI;
  const smooth = (a: number, b: number, x: number) => THREE.MathUtils.smoothstep(x, a, b);

  // === 1. Idle (1.60s) ===
  const idleDur = 1.6;
  const idleT = sampleTimes(idleDur, 32);
  const idle = new THREE.AnimationClip("Idle", idleDur, []);
  addPositionTrack(
    idle,
    "Spider_Core",
    idleT,
    idleT.map((t) => {
      const p = (t / idleDur) * PI * 2;
      return [0, CORE_REST_Y + 0.014 * sin(p), 0.06];
    }),
  );
  addRotationTrack(
    idle,
    "Spider_Core",
    idleT,
    idleT.map((t) => {
      const p = (t / idleDur) * PI * 2;
      return [0.02 * sin(p), 0.025 * sin(p * 0.5), 0.015 * cos(p)];
    }),
  );
  addRotationTrack(
    idle,
    "Spider_Abdomen",
    idleT,
    idleT.map((t) => {
      const p = (t / idleDur) * PI * 2;
      return [0.065 * sin(p - 0.5), 0.03 * cos(p), 0];
    }),
  );
  for (const side of [1, -1] as const) {
    const tag = side > 0 ? "L" : "R";
    addRotationTrack(
      idle,
      `Spider_Fang_${tag}`,
      idleT,
      idleT.map((t) => {
        const p = (t / idleDur) * PI * 2;
        const twitch = 0.08 * sin(p * 2 + (side > 0 ? 0 : 0.7));
        return [0.04 * sin(p), side * (0.06 + twitch), 0];
      }),
    );
    addRotationTrack(
      idle,
      `Spider_Palp_${tag}`,
      idleT,
      idleT.map((t) => {
        const p = (t / idleDur) * PI * 2;
        return [-0.08 + 0.1 * sin(p * 2 + side), side * 0.06 * cos(p), 0];
      }),
    );
  }
  for (const leg of legs) {
    const s = leg.side;
    addRotationTrack(
      idle,
      `${leg.id}_Hip`,
      idleT,
      idleT.map((t) => {
        const p = (t / idleDur) * PI * 2;
        // Compensação sutil no joelho/quadril para manter patas estáveis no solo durante respiração
        return [0, leg.yaw, -s * 0.035 * sin(p)];
      }),
    );
    addRotationTrack(
      idle,
      `${leg.id}_Knee`,
      idleT,
      idleT.map((t) => {
        const p = (t / idleDur) * PI * 2;
        return [0, 0, s * 0.065 * sin(p)];
      }),
    );
  }

  // === 2. Walk (0.88s) — marcha tetrapod real de 8 pernas, ZERO root drift ===
  const walkDur = 0.88;
  const walkT = sampleTimes(walkDur, 32);
  const walk = new THREE.AnimationClip("Walk", walkDur, []);
  addPositionTrack(
    walk,
    "Spider_Core",
    walkT,
    walkT.map((t) => {
      const p = (t / walkDur) * PI * 2;
      return [0.018 * sin(p), CORE_REST_Y + 0.022 * sin(p * 2), 0.06];
    }),
  );
  addRotationTrack(
    walk,
    "Spider_Core",
    walkT,
    walkT.map((t) => {
      const p = (t / walkDur) * PI * 2;
      return [0.03 * sin(p * 2), 0.05 * sin(p), 0.055 * cos(p)];
    }),
  );
  addRotationTrack(
    walk,
    "Spider_Abdomen",
    walkT,
    walkT.map((t) => {
      const p = (t / walkDur) * PI * 2;
      return [0.05 * sin(p * 2 - 0.8), -0.09 * sin(p), -0.04 * cos(p)];
    }),
  );
  for (const side of [1, -1] as const) {
    const tag = side > 0 ? "L" : "R";
    addRotationTrack(
      walk,
      `Spider_Palp_${tag}`,
      walkT,
      walkT.map((t) => {
        const p = (t / walkDur) * PI * 2;
        return [0.12 * sin(p + (side > 0 ? 0 : PI)), side * 0.08 * cos(p), 0];
      }),
    );
  }
  for (const leg of legs) {
    const s = leg.side;
    const phaseOff = leg.group === "A" ? 0 : PI;
    const swingAmp = leg.index === 1 || leg.index === 4 ? 0.24 : 0.28;
    const liftAmp = leg.index === 1 || leg.index === 4 ? 0.28 : 0.24;

    addRotationTrack(
      walk,
      `${leg.id}_Hip`,
      walkT,
      walkT.map((t) => {
        const p = (t / walkDur) * PI * 2 + phaseOff;
        // Quando sin(p) > 0: fase aérea (levanta a pata e avança para frente +Z)
        const lift = Math.max(0, sin(p));
        // Em lado esquerdo (+X), girar -yaw leva para frente (+Z); no direito (-X), +yaw leva para frente (+Z)
        const stride = -s * swingAmp * cos(p);
        return [0, leg.yaw + stride, s * liftAmp * lift];
      }),
    );
    addRotationTrack(
      walk,
      `${leg.id}_Knee`,
      walkT,
      walkT.map((t) => {
        const p = (t / walkDur) * PI * 2 + phaseOff;
        const lift = Math.max(0, sin(p));
        return [0, 0, -s * 0.22 * lift];
      }),
    );
    addRotationTrack(
      walk,
      `${leg.id}_Tarsus`,
      walkT,
      walkT.map((t) => {
        const p = (t / walkDur) * PI * 2 + phaseOff;
        const lift = Math.max(0, sin(p));
        return [0, 0, -s * 0.18 * lift];
      }),
    );
  }

  // === 3. Attack (1.05s) — ergue patas dianteiras, abre quelíceras, bote + mordida (cue ~460 ms) ===
  const atkDur = 1.05;
  const atkT = sampleTimes(atkDur, 40);
  const attack = new THREE.AnimationClip("Attack", atkDur, []);

  const rearCurve = (u: number) => smooth(0.0, 0.26, u) * (1 - smooth(0.32, 0.48, u));
  const lungeCurve = (u: number) => smooth(0.28, 0.44, u) * (1 - smooth(0.56, 0.94, u));
  const biteSnap = (u: number) => smooth(0.38, 0.46, u) * (1 - smooth(0.6, 0.9, u));

  addPositionTrack(
    attack,
    "Spider_Core",
    atkT,
    atkT.map((t) => {
      const u = t / atkDur;
      const rear = rearCurve(u);
      const lunge = lungeCurve(u);
      return [
        0,
        CORE_REST_Y + 0.14 * rear - 0.04 * lunge,
        0.06 - 0.12 * rear + 0.3 * lunge,
      ];
    }),
  );
  addRotationTrack(
    attack,
    "Spider_Core",
    atkT,
    atkT.map((t) => {
      const u = t / atkDur;
      const rear = rearCurve(u);
      const lunge = lungeCurve(u);
      return [-0.36 * rear + 0.22 * lunge, 0, 0];
    }),
  );
  addRotationTrack(
    attack,
    "Spider_Abdomen",
    atkT,
    atkT.map((t) => {
      const u = t / atkDur;
      const rear = rearCurve(u);
      const lunge = lungeCurve(u);
      return [0.3 * rear - 0.16 * lunge, 0, 0];
    }),
  );
  for (const side of [1, -1] as const) {
    const tag = side > 0 ? "L" : "R";
    addRotationTrack(
      attack,
      `Spider_Fang_${tag}`,
      atkT,
      atkT.map((t) => {
        const u = t / atkDur;
        const spread = smooth(0.06, 0.34, u) * (1 - smooth(0.38, 0.46, u));
        const snap = biteSnap(u);
        return [-0.35 * spread + 0.28 * snap, side * (0.42 * spread - 0.28 * snap), 0];
      }),
    );
    addRotationTrack(
      attack,
      `Spider_Palp_${tag}`,
      atkT,
      atkT.map((t) => {
        const u = t / atkDur;
        const rear = rearCurve(u);
        const lunge = lungeCurve(u);
        return [-0.65 * rear + 0.35 * lunge, side * 0.35 * rear, 0];
      }),
    );
  }
  for (const leg of legs) {
    const s = leg.side;
    const isFront = leg.index === 1;
    const isSecond = leg.index === 2;
    addRotationTrack(
      attack,
      `${leg.id}_Hip`,
      atkT,
      atkT.map((t) => {
        const u = t / atkDur;
        const rear = rearCurve(u);
        const lunge = lungeCurve(u);
        if (isFront) {
          // Patas dianteiras erguem-se em ameaça e golpeiam para baixo no bote!
          return [0, leg.yaw - s * (0.28 * rear + 0.22 * lunge), s * (0.78 * rear - 0.14 * lunge)];
        }
        if (isSecond) {
          return [0, leg.yaw - s * 0.16 * lunge, s * (0.22 * rear - 0.06 * lunge)];
        }
        return [0, leg.yaw + s * 0.12 * lunge, -s * 0.12 * rear];
      }),
    );
    addRotationTrack(
      attack,
      `${leg.id}_Knee`,
      atkT,
      atkT.map((t) => {
        const u = t / atkDur;
        const rear = rearCurve(u);
        const lunge = lungeCurve(u);
        if (isFront) return [0, 0, s * (0.35 * rear - 0.22 * lunge)];
        return [0, 0, s * 0.12 * rear];
      }),
    );
  }

  // === 4. Hit (0.50s) — recuo brusco ao dano sem drift ===
  const hitDur = 0.5;
  const hitT = sampleTimes(hitDur, 20);
  const hit = new THREE.AnimationClip("Hit", hitDur, []);
  const jolt = (u: number) => sin(PI * Math.min(1, u / 0.85)) * (u < 0.85 ? 1 : 0);

  addPositionTrack(
    hit,
    "Spider_Core",
    hitT,
    hitT.map((t) => {
      const k = jolt(t / hitDur);
      return [0, CORE_REST_Y - 0.06 * k, 0.06 - 0.14 * k];
    }),
  );
  addRotationTrack(
    hit,
    "Spider_Core",
    hitT,
    hitT.map((t) => {
      const k = jolt(t / hitDur);
      return [-0.2 * k, 0.1 * k, 0.12 * k];
    }),
  );
  addRotationTrack(
    hit,
    "Spider_Abdomen",
    hitT,
    hitT.map((t) => {
      const k = jolt(t / hitDur);
      return [0.24 * k, -0.15 * k, 0];
    }),
  );
  for (const leg of legs) {
    const s = leg.side;
    addRotationTrack(
      hit,
      `${leg.id}_Hip`,
      hitT,
      hitT.map((t) => {
        const k = jolt(t / hitDur);
        const frontLift = leg.index <= 2 ? 0.34 : 0.12;
        return [0, leg.yaw, s * frontLift * k];
      }),
    );
  }

  // === 5. Death (1.10s) — "death curl" aracnídeo clássico, pousando no chão e segurando pose ===
  const deathDur = 1.1;
  const deathT = sampleTimes(deathDur, 32);
  const death = new THREE.AnimationClip("Death", deathDur, []);
  const collapse = (u: number) => smooth(0.0, 0.82, u);
  const curl = (u: number) => smooth(0.12, 0.94, u);

  addPositionTrack(
    death,
    "Spider_Core",
    deathT,
    deathT.map((t) => {
      const u = t / deathDur;
      const c = collapse(u);
      const bounce = sin(u * PI) * 0.06 * (1 - c);
      return [0, CORE_REST_Y * (1 - c * 0.56) + bounce, 0.06 - 0.06 * c];
    }),
  );
  addRotationTrack(
    death,
    "Spider_Core",
    deathT,
    deathT.map((t) => {
      const c = collapse(t / deathDur);
      return [0.18 * c, 0.12 * c, 0.24 * c];
    }),
  );
  addRotationTrack(
    death,
    "Spider_Abdomen",
    deathT,
    deathT.map((t) => {
      const c = collapse(t / deathDur);
      return [-0.28 * c, 0, -0.12 * c];
    }),
  );
  for (const side of [1, -1] as const) {
    const tag = side > 0 ? "L" : "R";
    addRotationTrack(
      death,
      `Spider_Fang_${tag}`,
      deathT,
      deathT.map((t) => {
        const c = curl(t / deathDur);
        return [0.3 * c, -side * 0.18 * c, 0];
      }),
    );
    addRotationTrack(
      death,
      `Spider_Palp_${tag}`,
      deathT,
      deathT.map((t) => {
        const c = curl(t / deathDur);
        return [0.55 * c, -side * 0.35 * c, 0];
      }),
    );
  }
  for (const leg of legs) {
    const s = leg.side;
    const asym = 0.85 + 0.12 * ((leg.index * 3 + (s > 0 ? 1 : 0)) % 3);
    addRotationTrack(
      death,
      `${leg.id}_Hip`,
      deathT,
      deathT.map((t) => {
        const c = curl(t / deathDur);
        return [0, leg.yaw + s * 0.1 * c, s * 0.24 * asym * c];
      }),
    );
    addRotationTrack(
      death,
      `${leg.id}_Knee`,
      deathT,
      deathT.map((t) => {
        const c = curl(t / deathDur);
        // Encolhe forte para dentro/baixo formando o arco orgânico de aranha abatida
        return [0, 0, -s * 1.08 * asym * c];
      }),
    );
    addRotationTrack(
      death,
      `${leg.id}_Tarsus`,
      deathT,
      deathT.map((t) => {
        const c = curl(t / deathDur);
        return [0, 0, -s * 0.95 * c];
      }),
    );
  }

  return [idle, walk, attack, hit, death];
}

export function buildAranhaGigante(): BuiltMonster {
  const root = new THREE.Group();
  root.name = "Aranha_Gigante";

  const legs = makeLegSpecs();
  buildSpiderGeometry(root, legs);
  const clips = buildSpiderClips(legs);

  return {
    id: "aranha-gigante",
    name: "Aranha Gigante",
    fileName: "aranha-gigante.glb",
    root,
    clips,
    spec: {
      size: "large",
      footprint: "Escalável: Médio 1×1 (batedora) ou Grande 2×2 (predadora)",
      // Em Grande 2x2: targetHeight = 0.80 u (envergadura ~1.88 u); em Médio 1x1: targetHeight = 0.42 u (envergadura ~0.99 u)
      targetHeight: 0.8,
      boardScale: 0.533,
      attackClip: "Attack",
      impactCueMs: 460,
      clips: {
        idle: "Idle",
        walk: "Walk",
        attack: "Attack",
        hit: "Hit",
        death: "Death",
      },
      notes:
        "Cap. 6 (Floresta Esquecida): rig aracnídeo autoral de 8 pernas em 3 segmentos, 8 olhos rubi, quelíceras e pedipalpos articulados. Marcha tetrapod alternada e bote com mordida (~460 ms), escalável entre 1×1 e 2×2.",
    },
  };
}
