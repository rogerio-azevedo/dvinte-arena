import * as THREE from "three";
import { add, geo, group, mat } from "../builder";
import { dorsalFinGeometry, loftGeometry, taperedTubeGeometry, wingMembraneGeometry } from "../sculpt";

interface DragonNodePose {
  pos?: [number, number, number];
  rot?: [number, number, number];
}

type PoseFn = (t: number) => Record<string, DragonNodePose>;

const REST_POS: Record<string, [number, number, number]> = {
  Dragon_Core: [0, 0.39, 0.02],
  Dragon_NeckBase: [0, 0.11, 0.21],
  Dragon_NeckMid: [0, 0.16, 0.11],
  Dragon_Head: [0, 0.13, 0.09],
  Dragon_Jaw: [0, -0.04, 0.04],
  Dragon_Wing_L: [0.13, 0.12, 0.10],
  Dragon_OuterWing_L: [0.27, 0.29, -0.07],
  Dragon_Wing_R: [-0.13, 0.12, 0.10],
  Dragon_OuterWing_R: [-0.27, 0.29, -0.07],
  Dragon_Leg_FL: [0.15, -0.05, 0.18],
  Dragon_Forearm_FL: [0.03, -0.14, -0.03],
  Dragon_Leg_FR: [-0.15, -0.05, 0.18],
  Dragon_Forearm_FR: [-0.03, -0.14, -0.03],
  Dragon_Leg_BL: [0.14, -0.04, -0.17],
  Dragon_Shin_BL: [0.04, -0.14, 0.04],
  Dragon_Leg_BR: [-0.14, -0.04, -0.17],
  Dragon_Shin_BR: [-0.04, -0.14, 0.04],
  Dragon_Tail_1: [0, -0.03, -0.22],
  Dragon_Tail_2: [0.05, -0.11, -0.22],
  Dragon_Tail_3: [0.13, -0.07, -0.18],
};

function addSpines(
  parent: THREE.Object3D,
  specs: Array<{ pos: [number, number, number]; len: number; h: number; t: number; rx?: number; ry?: number }>,
  material: THREE.Material,
): void {
  for (const s of specs) {
    add(
      parent,
      dorsalFinGeometry(s.len, s.h, s.t, 0.65),
      material,
      s.pos,
      [s.rx ?? 0, s.ry ?? 0, 0],
    );
  }
}

function buildPaw(
  parent: THREE.Object3D,
  sideSign: 1 | -1,
  pos: [number, number, number],
  scaleMat: THREE.Material,
  darkMat: THREE.Material,
  clawMat: THREE.Material,
): void {
  const paw = group(parent, sideSign > 0 ? "Paw_L" : "Paw_R", pos);
  // Base achatada da pata pousando perfeitamente no chão (y = -0.05 local => y = 0.00 mundo)
  add(paw, geo.cyl(0.052, 0.068, 0.052, 10), scaleMat, [0, -0.024, 0.015], [0, 0, 0], [1.05, 1, 1.25]);
  add(paw, geo.box(0.085, 0.026, 0.08), darkMat, [0, -0.012, 0.02]);

  // 3 dedos frontais com garras curvas de marfim/obsidiana
  const toes: Array<[number, number]> = [
    [-0.038 * sideSign, -0.26 * sideSign],
    [0, 0],
    [0.038 * sideSign, 0.26 * sideSign],
  ];
  for (const [tx, ty] of toes) {
    const toe = group(paw, "Toe", [tx, -0.032, 0.062]);
    toe.rotation.y = ty;
    add(toe, geo.capsule(0.017, 0.032), scaleMat, [0, 0.002, 0.01], [Math.PI / 2, 0, 0]);
    const claw = taperedTubeGeometry(
      [
        [0, 0.004, 0.026],
        [0, 0.012, 0.052],
        [0, -0.016, 0.072],
      ],
      [0.013, 0.009, 0.0025],
      8,
      7,
    );
    add(toe, claw, clawMat);
  }

  // Esporão traseiro
  const dew = taperedTubeGeometry(
    [
      [0, -0.025, -0.035],
      [0, -0.028, -0.062],
      [0, -0.042, -0.075],
    ],
    [0.011, 0.007, 0.002],
    6,
    6,
  );
  add(paw, dew, clawMat);
}

function buildWing(
  core: THREE.Object3D,
  side: "L" | "R",
  materials: {
    scaleMain: THREE.Material;
    scaleDark: THREE.Material;
    horn: THREE.Material;
    hornTip: THREE.Material;
    membrane: THREE.Material;
    membraneInner: THREE.Material;
  },
): void {
  const s = side === "L" ? 1 : -1;
  const wing = group(core, `Dragon_Wing_${side}`, REST_POS[`Dragon_Wing_${side}`]);

  // Musculatura dorsal do ombro alar integrada ao tronco
  add(
    wing,
    geo.box(0.085, 0.085, 0.13),
    materials.scaleDark,
    [-s * 0.01, -0.005, -0.02],
    [0.18, s * 0.2, s * 0.35],
  );

  // Osso interno da asa (úmero + antebraço alar) até a articulação do punho
  const wrist: [number, number, number] = [s * 0.27, 0.29, -0.07];
  const elbow: [number, number, number] = [s * 0.14, 0.11, -0.11];
  const armBone = taperedTubeGeometry(
    [[0, 0.01, 0], elbow, wrist],
    [0.038, 0.029, 0.026],
    12,
    8,
  );
  add(wing, armBone, materials.scaleDark);

  // Membrana interna conectando a asa ao flanco do tronco
  const innerMem = wingMembraneGeometry(
    [0, 0.0, -0.01],
    wrist,
    [-s * 0.02, -0.06, -0.24],
    [s * 0.24, 0.04, -0.26],
    { arch: 0.025, scallop: 0.2, uSegs: 6, vSegs: 6 },
  );
  add(wing, innerMem, materials.membrane);

  // Asa externa articulada (punho -> dedos + velas recortadas)
  const outer = group(wing, `Dragon_OuterWing_${side}`, REST_POS[`Dragon_OuterWing_${side}`]);
  add(outer, geo.sphere(0.032, 8), materials.scaleMain);

  // Garra-polegar curva no topo da dobra da asa (ícone de dragão clássico!)
  const thumb = taperedTubeGeometry(
    [
      [0, 0.01, 0.01],
      [s * 0.025, 0.055, 0.055],
      [s * 0.015, 0.075, 0.105],
    ],
    [0.017, 0.011, 0.0025],
    8,
    7,
  );
  add(outer, thumb, materials.hornTip);

  // 4 dedos alongados da asa em leque
  const f1Tip: [number, number, number] = [s * 0.45, 0.23, -0.06];
  const f2Tip: [number, number, number] = [s * 0.43, -0.02, -0.22];
  const f3Tip: [number, number, number] = [s * 0.27, -0.20, -0.32];
  const f4Tip: [number, number, number] = [s * 0.08, -0.26, -0.29];

  const fingers: Array<{ mid: [number, number, number]; tip: [number, number, number]; r0: number }> = [
    { mid: [s * 0.24, 0.16, -0.01], tip: f1Tip, r0: 0.023 },
    { mid: [s * 0.24, 0.03, -0.10], tip: f2Tip, r0: 0.017 },
    { mid: [s * 0.16, -0.07, -0.16], tip: f3Tip, r0: 0.014 },
    { mid: [s * 0.06, -0.12, -0.15], tip: f4Tip, r0: 0.012 },
  ];

  for (const f of fingers) {
    const boneMesh = taperedTubeGeometry(
      [[0, 0, 0], f.mid, f.tip],
      [f.r0, f.r0 * 0.65, 0.004],
      10,
      7,
    );
    add(outer, boneMesh, materials.scaleDark);
  }

  // Painéis da membrana esticados entre cada par de dedos com recorte em arco
  const panels: Array<[[number, number, number], [number, number, number], THREE.Material]> = [
    [f1Tip, f2Tip, materials.membrane],
    [f2Tip, f3Tip, materials.membraneInner],
    [f3Tip, f4Tip, materials.membrane],
    [f4Tip, [-s * 0.03, -0.25, -0.19], materials.membraneInner],
  ];
  for (const [tipA, tipB, memMat] of panels) {
    const panel = wingMembraneGeometry([0, 0, 0], tipA, [0, -0.01, -0.02], tipB, {
      arch: 0.03,
      scallop: 0.22,
      uSegs: 6,
      vSegs: 6,
    });
    add(outer, panel, memMat);
  }
}

export function createRedDragonModel(): THREE.Group {
  // Paleta estilizada KayKit / D&D 3.5 Dragão Vermelho
  const scaleMain = mat(0xb5211b, { rough: 0.62, metal: 0.08 });
  const scaleDark = mat(0x721112, { rough: 0.64, metal: 0.12 });
  const scaleBright = mat(0xdc3e26, { rough: 0.54, metal: 0.06 });
  const belly = mat(0xddb16a, { rough: 0.72, metal: 0.08 });
  const bellyDark = mat(0xba8846, { rough: 0.76, metal: 0.08 });
  const horn = mat(0x241a18, { rough: 0.26, metal: 0.28 });
  const hornTip = mat(0xeadbc0, { rough: 0.3, metal: 0.12 });
  const eye = mat(0xffbe1a, { rough: 0.18, metal: 0.1, emissive: 0xff8000, emit: 1.25 });
  const pupil = mat(0x140806, { rough: 0.15 });
  const mouth = mat(0x4a0f12, { rough: 0.72 });
  const tongue = mat(0x9e242a, { rough: 0.6 });
  const ember = mat(0xff6b1a, { rough: 0.3, emissive: 0xff4800, emit: 1.5 });
  const membrane = new THREE.MeshStandardMaterial({
    color: 0x992818,
    roughness: 0.76,
    metalness: 0.04,
    side: THREE.DoubleSide,
  });
  const membraneInner = new THREE.MeshStandardMaterial({
    color: 0xb83c1e,
    roughness: 0.74,
    metalness: 0.04,
    side: THREE.DoubleSide,
  });

  const root = new THREE.Group();
  root.name = "Dragao_Vermelho";

  // 1. TRONCO (Dragon_Core)
  const core = group(root, "Dragon_Core", REST_POS.Dragon_Core);
  const torso = loftGeometry(
    [
      { center: [0, 0.04, 0.26], rx: 0.115, ry: 0.105, flatBottom: 0.9, ridge: 0.02 },
      { center: [0, 0.03, 0.17], rx: 0.175, ry: 0.165, flatBottom: 0.88, ridge: 0.025 },
      { center: [0, 0.02, 0.05], rx: 0.165, ry: 0.155, flatBottom: 0.88, ridge: 0.025 },
      { center: [0, 0.00, -0.08], rx: 0.132, ry: 0.125, flatBottom: 0.9, ridge: 0.02 },
      { center: [0, -0.01, -0.20], rx: 0.145, ry: 0.132, flatBottom: 0.88, ridge: 0.02 },
      { center: [0, -0.03, -0.28], rx: 0.095, ry: 0.09, flatBottom: 0.9 },
    ],
    14,
  );
  add(core, torso, scaleMain, [0, 0, 0], [0, 0, 0], [1, 1, 1], "Tronco");

  // Musculatura peitoral e flancos para transição orgânica com os membros e asas
  for (const s of [-1, 1] as const) {
    add(core, geo.box(0.08, 0.12, 0.17), scaleMain, [s * 0.135, -0.015, 0.15], [0.12, s * 0.22, -s * 0.18]);
    add(core, geo.box(0.07, 0.1, 0.15), scaleDark, [s * 0.13, 0.065, 0.12], [-0.1, s * 0.18, s * 0.35]);
    add(core, geo.box(0.075, 0.11, 0.16), scaleMain, [s * 0.125, -0.02, -0.15], [-0.14, -s * 0.18, -s * 0.16]);
  }

  // Placas dorsais blindadas ao longo das costas
  add(core, geo.box(0.16, 0.045, 0.36), scaleDark, [0, 0.145, 0.01], [0.06, 0, 0]);
  add(core, geo.box(0.13, 0.04, 0.22), scaleBright, [0, 0.158, 0.09], [0.08, 0, 0]);

  // Escamas ventrais douradas segmentadas (peito + ventre clássico do dragão vermelho)
  const bellyPlates: Array<[number, number, number, number, number]> = [
    [0, -0.065, 0.21, 0.13, 0.08],
    [0, -0.105, 0.14, 0.16, 0.085],
    [0, -0.118, 0.06, 0.16, 0.085],
    [0, -0.108, -0.02, 0.14, 0.08],
    [0, -0.098, -0.10, 0.125, 0.08],
    [0, -0.098, -0.18, 0.115, 0.075],
  ];
  bellyPlates.forEach(([x, y, z, w, l], i) => {
    add(
      core,
      geo.box(w, 0.038, l),
      i % 2 === 0 ? belly : bellyDark,
      [x, y, z],
      [i === 0 ? -0.35 : i === 1 ? -0.14 : 0.04, 0, 0],
    );
  });

  // Crista dorsal nas costas
  addSpines(
    core,
    [
      { pos: [0, 0.165, 0.16], len: 0.07, h: 0.09, t: 0.026 },
      { pos: [0, 0.17, 0.07], len: 0.075, h: 0.105, t: 0.028 },
      { pos: [0, 0.155, -0.03], len: 0.07, h: 0.095, t: 0.026 },
      { pos: [0, 0.135, -0.13], len: 0.065, h: 0.082, t: 0.024 },
      { pos: [0, 0.11, -0.22], len: 0.055, h: 0.068, t: 0.022 },
    ],
    hornTip,
  );

  // 2. PESCOÇO EM S + CABEÇA ICÔNICA DE DRAGÃO VERMELHO
  const neckBase = group(core, "Dragon_NeckBase", REST_POS.Dragon_NeckBase);
  const neckLowerMesh = loftGeometry(
    [
      { center: [0, -0.02, -0.03], rx: 0.105, ry: 0.10, pitch: -0.45 },
      { center: [0, 0.06, 0.04], rx: 0.088, ry: 0.086, pitch: -0.62, ridge: 0.015 },
      { center: [0, 0.15, 0.10], rx: 0.078, ry: 0.078, pitch: -0.75, ridge: 0.015 },
    ],
    12,
  );
  add(neckBase, neckLowerMesh, scaleMain);
  add(neckBase, geo.box(0.09, 0.03, 0.07), belly, [0, 0.02, 0.075], [-0.82, 0, 0]);
  add(neckBase, geo.box(0.082, 0.03, 0.07), bellyDark, [0, 0.085, 0.115], [-0.88, 0, 0]);
  addSpines(
    neckBase,
    [
      { pos: [0, 0.09, -0.03], len: 0.06, h: 0.085, t: 0.024, rx: -0.55 },
      { pos: [0, 0.16, 0.02], len: 0.058, h: 0.085, t: 0.024, rx: -0.65 },
    ],
    hornTip,
  );

  const neckMid = group(neckBase, "Dragon_NeckMid", REST_POS.Dragon_NeckMid);
  const neckUpperMesh = loftGeometry(
    [
      { center: [0, -0.01, -0.01], rx: 0.076, ry: 0.076, pitch: -0.75 },
      { center: [0, 0.06, 0.045], rx: 0.072, ry: 0.072, pitch: -0.55, ridge: 0.015 },
      { center: [0, 0.13, 0.09], rx: 0.076, ry: 0.074, pitch: -0.25, ridge: 0.018 },
    ],
    12,
  );
  add(neckMid, neckUpperMesh, scaleMain);
  add(neckMid, geo.box(0.076, 0.026, 0.065), belly, [0, 0.02, 0.075], [-0.92, 0, 0]);
  add(neckMid, geo.box(0.072, 0.026, 0.065), bellyDark, [0, 0.08, 0.105], [-0.75, 0, 0]);
  addSpines(
    neckMid,
    [
      { pos: [0, 0.07, -0.02], len: 0.055, h: 0.08, t: 0.022, rx: -0.6 },
      { pos: [0, 0.13, 0.015], len: 0.055, h: 0.082, t: 0.022, rx: -0.45 },
    ],
    hornTip,
  );

  // Cabeça
  const head = group(neckMid, "Dragon_Head", REST_POS.Dragon_Head);
  const skull = loftGeometry(
    [
      { center: [0, 0.03, -0.04], rx: 0.105, ry: 0.092, flatBottom: 0.85, ridge: 0.02 },
      { center: [0, 0.03, 0.04], rx: 0.112, ry: 0.095, flatBottom: 0.78, ridge: 0.022 },
      { center: [0, 0.015, 0.14], rx: 0.082, ry: 0.068, flatBottom: 0.65, ridge: 0.016 },
      { center: [0, 0.008, 0.24], rx: 0.056, ry: 0.048, flatBottom: 0.6, ridge: 0.01 },
      { center: [0, 0.004, 0.295], rx: 0.034, ry: 0.030, flatBottom: 0.65 },
    ],
    10,
  );
  add(head, skull, scaleMain, [0, 0, 0], [0, 0, 0], [1, 1, 1], "Cranio");

  // Ponte nasal escarlate + chifre nasal característico
  add(head, geo.box(0.068, 0.026, 0.16), scaleBright, [0, 0.068, 0.14], [0.14, 0, 0]);
  add(head, geo.cone(0.022, 0.068, 7), hornTip, [0, 0.065, 0.255], [0.22, 0, 0]);

  // Narinas marcadas
  for (const s of [-1, 1] as const) {
    add(head, geo.sphere(0.015, 8), scaleDark, [s * 0.028, 0.034, 0.268]);
    add(head, geo.sphere(0.009, 6), pupil, [s * 0.03, 0.034, 0.278]);
  }

  // Sobrancelhas ferozes + olhos dourados incandescentes + pupila vertical
  for (const s of [-1, 1] as const) {
    add(
      head,
      geo.box(0.052, 0.026, 0.085),
      scaleDark,
      [s * 0.082, 0.082, 0.085],
      [0.24, s * 0.18, -s * 0.24],
    );
    add(head, geo.sphere(0.026, 10), eye, [s * 0.084, 0.052, 0.105]);
    add(head, geo.box(0.008, 0.034, 0.016), pupil, [s * 0.103, 0.052, 0.114], [0, s * 0.25, 0]);

    // Grandes chifres principais varridos para trás (marca registrada do Dragão Vermelho D&D 3.5!)
    const mainHorn = taperedTubeGeometry(
      [
        [s * 0.072, 0.085, 0.01],
        [s * 0.125, 0.155, -0.08],
        [s * 0.155, 0.215, -0.20],
        [s * 0.150, 0.255, -0.31],
      ],
      [0.036, 0.027, 0.017, 0.004],
      12,
      8,
    );
    add(head, mainHorn, horn);

    const hornCap = taperedTubeGeometry(
      [
        [s * 0.153, 0.205, -0.18],
        [s * 0.152, 0.242, -0.265],
        [s * 0.148, 0.262, -0.33],
      ],
      [0.019, 0.012, 0.003],
      8,
      7,
    );
    add(head, hornCap, hornTip);

    // Chifres laterais da bochecha + gola/babado de placas do Dragão Vermelho
    const cheekHorn = taperedTubeGeometry(
      [
        [s * 0.095, 0.01, 0.02],
        [s * 0.145, 0.018, -0.05],
        [s * 0.175, 0.035, -0.13],
      ],
      [0.021, 0.014, 0.003],
      8,
      6,
    );
    add(head, cheekHorn, hornTip);

    add(
      head,
      dorsalFinGeometry(0.11, 0.08, 0.022, 0.7),
      scaleBright,
      [s * 0.095, 0.035, -0.035],
      [-0.3, s * 0.45, -s * 0.55],
    );
  }

  // Palato escuro + brasa de fogo na garganta + presas superiores
  add(head, geo.box(0.082, 0.024, 0.19), mouth, [0, -0.026, 0.155]);
  add(head, geo.sphere(0.036, 8), ember, [0, -0.028, 0.085]);
  for (const s of [-1, 1] as const) {
    add(head, geo.cone(0.012, 0.044, 6), hornTip, [s * 0.036, -0.044, 0.245], [Math.PI, 0, 0]);
    add(head, geo.cone(0.009, 0.03, 6), hornTip, [s * 0.044, -0.038, 0.19], [Math.PI, 0, 0]);
    add(head, geo.cone(0.008, 0.026, 6), hornTip, [s * 0.05, -0.036, 0.14], [Math.PI, 0, 0]);
  }

  // Origem oficial do Sopro de Fogo / Spell_Origin dentro da boca
  group(head, "Spell_Origin", [0, -0.032, 0.24]);

  // Mandíbula inferior articulada (Dragon_Jaw)
  const jaw = group(head, "Dragon_Jaw", REST_POS.Dragon_Jaw);
  const jawMesh = loftGeometry(
    [
      { center: [0, 0.002, 0.0], rx: 0.078, ry: 0.032, flatBottom: 0.85 },
      { center: [0, -0.008, 0.10], rx: 0.064, ry: 0.030, flatBottom: 0.8 },
      { center: [0, -0.006, 0.19], rx: 0.042, ry: 0.025, flatBottom: 0.8 },
      { center: [0, -0.002, 0.235], rx: 0.024, ry: 0.018, flatBottom: 0.85 },
    ],
    8,
  );
  add(jaw, jawMesh, scaleDark);
  add(jaw, geo.box(0.068, 0.02, 0.16), belly, [0, -0.024, 0.11]);
  add(jaw, geo.box(0.055, 0.016, 0.15), tongue, [0, 0.014, 0.12]);
  for (const s of [-1, 1] as const) {
    add(jaw, geo.cone(0.009, 0.032, 6), hornTip, [s * 0.028, 0.022, 0.20]);
    add(jaw, geo.cone(0.007, 0.022, 6), hornTip, [s * 0.036, 0.018, 0.145]);
    // Esporões de queixo
    add(jaw, geo.cone(0.012, 0.042, 6), hornTip, [s * 0.042, -0.028, 0.075], [-2.4, 0, s * 0.25]);
  }

  // 3. ASAS ARTICULADAS (Esquerda e Direita)
  buildWing(core, "L", { scaleMain, scaleDark, horn, hornTip, membrane, membraneInner });
  buildWing(core, "R", { scaleMain, scaleDark, horn, hornTip, membrane, membraneInner });

  // 4. QUATRO PERNAS MUSCULOSAS COM GARRAS FIRMEMENTE EM y = 0.00
  for (const side of ["L", "R"] as const) {
    const s = side === "L" ? 1 : -1;

    // Pata dianteira robusta com ombreira blindada integrada ao tórax
    const legF = group(core, `Dragon_Leg_F${side}`, REST_POS[`Dragon_Leg_F${side}`]);
    const upperF = loftGeometry(
      [
        { center: [-s * 0.03, 0.055, 0.0], rx: 0.084, ry: 0.092, ridge: 0.012 },
        { center: [0.0, 0.01, -0.005], rx: 0.082, ry: 0.088 },
        { center: [s * 0.02, -0.06, -0.018], rx: 0.068, ry: 0.072 },
        { center: [s * 0.03, -0.14, -0.03], rx: 0.056, ry: 0.06 },
      ],
      10,
    );
    add(legF, upperF, scaleMain);
    // Placa blindada do ombro (substitui junta esférica exposta)
    add(legF, geo.box(0.062, 0.095, 0.125), scaleDark, [s * 0.028, 0.032, 0.0], [0.12, s * 0.15, -s * 0.24]);
    add(legF, dorsalFinGeometry(0.065, 0.048, 0.022, 0.55), hornTip, [s * 0.045, 0.065, -0.01], [0, 0, -s * 0.55]);

    const forearmF = group(legF, `Dragon_Forearm_F${side}`, REST_POS[`Dragon_Forearm_F${side}`]);
    const lowerF = loftGeometry(
      [
        { center: [0, 0.015, 0], rx: 0.058, ry: 0.06 },
        { center: [0, -0.065, 0.03], rx: 0.052, ry: 0.054 },
        { center: [0, -0.145, 0.058], rx: 0.050, ry: 0.052 },
      ],
      10,
    );
    add(forearmF, lowerF, scaleMain);
    add(forearmF, geo.box(0.045, 0.1, 0.05), scaleDark, [s * 0.018, -0.055, 0.01], [-0.36, 0, 0]);
    // Esporão do cotovelo
    add(forearmF, geo.cone(0.018, 0.058, 6), hornTip, [s * 0.01, -0.005, -0.054], [-1.35, 0, 0]);
    // Pata dianteira: core(0.39) + legF(-0.05) + forearmF(-0.14) + paw(-0.15) = +0.05 => base da pata em y = 0.00!
    buildPaw(forearmF, s, [0, -0.15, 0.06], scaleMain, scaleDark, hornTip);

    // Pata traseira (coxa digitígrada pesada e integrada à pélvis)
    const legB = group(core, `Dragon_Leg_B${side}`, REST_POS[`Dragon_Leg_B${side}`]);
    const thighB = loftGeometry(
      [
        { center: [-s * 0.035, 0.05, 0.0], rx: 0.096, ry: 0.105, ridge: 0.014 },
        { center: [0.0, 0.01, 0.01], rx: 0.095, ry: 0.105 },
        { center: [s * 0.025, -0.06, 0.028], rx: 0.078, ry: 0.084 },
        { center: [s * 0.04, -0.14, 0.04], rx: 0.06, ry: 0.064 },
      ],
      10,
    );
    add(legB, thighB, scaleMain);
    // Placa blindada da coxa (substitui junta esférica exposta)
    add(legB, geo.box(0.064, 0.11, 0.14), scaleDark, [s * 0.032, 0.02, -0.005], [-0.18, -s * 0.12, -s * 0.22]);

    const shinB = group(legB, `Dragon_Shin_B${side}`, REST_POS[`Dragon_Shin_B${side}`]);
    const lowerB = loftGeometry(
      [
        { center: [0, 0.015, 0], rx: 0.060, ry: 0.062 },
        { center: [0, -0.075, -0.042], rx: 0.052, ry: 0.054 },
        { center: [0, -0.155, -0.068], rx: 0.052, ry: 0.054 },
      ],
      10,
    );
    add(shinB, lowerB, scaleMain);
    add(shinB, geo.box(0.044, 0.105, 0.048), scaleDark, [s * 0.016, -0.065, -0.04], [0.42, 0, 0]);
    add(shinB, geo.cone(0.018, 0.055, 6), hornTip, [0, -0.065, -0.088], [-1.5, 0, 0]);
    // Pata traseira: core(0.39) + legB(-0.04) + shinB(-0.14) + paw(-0.16) = +0.05 => base da pata em y = 0.00!
    buildPaw(shinB, s, [0, -0.16, -0.06], scaleMain, scaleDark, hornTip);
  }

  // 5. CAUDA ARTICULADA DE 3 SEGMENTOS COM PONTA DE SETA/LANÇA
  const tail1 = group(core, "Dragon_Tail_1", REST_POS.Dragon_Tail_1);
  const tail1Mesh = loftGeometry(
    [
      { center: [0, 0.0, 0.02], rx: 0.095, ry: 0.092, flatBottom: 0.88, ridge: 0.015 },
      { center: [0.022, -0.055, -0.10], rx: 0.076, ry: 0.074, flatBottom: 0.88, ridge: 0.015 },
      { center: [0.05, -0.11, -0.22], rx: 0.060, ry: 0.058, flatBottom: 0.9, ridge: 0.012 },
    ],
    10,
  );
  add(tail1, tail1Mesh, scaleMain);
  add(tail1, geo.box(0.08, 0.024, 0.14), belly, [0.02, -0.095, -0.10], [0.42, -0.2, 0]);
  addSpines(
    tail1,
    [
      { pos: [0.012, 0.055, -0.06], len: 0.055, h: 0.066, t: 0.02, rx: 0.35, ry: -0.2 },
      { pos: [0.036, -0.005, -0.16], len: 0.05, h: 0.058, t: 0.018, rx: 0.35, ry: -0.22 },
    ],
    hornTip,
  );

  const tail2 = group(tail1, "Dragon_Tail_2", REST_POS.Dragon_Tail_2);
  const tail2Mesh = loftGeometry(
    [
      { center: [0, 0, 0.01], rx: 0.058, ry: 0.056, ridge: 0.012 },
      { center: [0.065, -0.045, -0.095], rx: 0.045, ry: 0.043, ridge: 0.01 },
      { center: [0.13, -0.07, -0.18], rx: 0.034, ry: 0.032, ridge: 0.008 },
    ],
    10,
  );
  add(tail2, tail2Mesh, scaleMain);
  add(tail2, geo.box(0.052, 0.018, 0.12), bellyDark, [0.06, -0.072, -0.09], [0.3, -0.55, 0]);
  addSpines(
    tail2,
    [
      { pos: [0.04, 0.01, -0.06], len: 0.048, h: 0.052, t: 0.016, rx: 0.25, ry: -0.5 },
      { pos: [0.10, -0.025, -0.14], len: 0.042, h: 0.044, t: 0.014, rx: 0.2, ry: -0.6 },
    ],
    hornTip,
  );

  const tail3 = group(tail2, "Dragon_Tail_3", REST_POS.Dragon_Tail_3);
  const tail3Mesh = loftGeometry(
    [
      { center: [0, 0, 0.01], rx: 0.033, ry: 0.031 },
      { center: [0.08, -0.01, -0.07], rx: 0.022, ry: 0.021 },
      { center: [0.15, 0.015, -0.11], rx: 0.012, ry: 0.012 },
    ],
    8,
  );
  add(tail3, tail3Mesh, scaleMain);

  // Ponta em lança/espada dracônica no fim da cauda
  const tipGroup = group(tail3, "Tail_Spade", [0.15, 0.015, -0.11]);
  tipGroup.rotation.set(0.18, -0.95, 0);
  add(tipGroup, geo.octa(0.048), scaleDark, [0, 0, -0.05], [0, 0, 0], [0.95, 0.36, 1.85]);
  add(tipGroup, dorsalFinGeometry(0.07, 0.052, 0.016, 0.7), hornTip, [0, 0.01, -0.04]);

  return root;
}

/** Gera um clipe suavemente amostrado a 30 fps no padrão KayKit. */
function sampleClip(name: string, duration: number, poseAt: PoseFn, fps = 24): THREE.AnimationClip {
  const steps = Math.max(8, Math.round(duration * fps));
  const times: number[] = [];
  for (let i = 0; i <= steps; i++) times.push((i / steps) * duration);

  const nodeNames = new Set<string>();
  const samples = times.map((time) => {
    const t = duration > 0 ? time / duration : 0;
    const pose = poseAt(t);
    for (const key of Object.keys(pose)) nodeNames.add(key);
    return pose;
  });

  const tracks: THREE.KeyframeTrack[] = [];
  const euler = new THREE.Euler(0, 0, 0, "YXZ");
  const quat = new THREE.Quaternion();

  for (const node of nodeNames) {
    const hasPos = samples.some((sample) => sample[node]?.pos !== undefined);
    const hasRot = samples.some((sample) => sample[node]?.rot !== undefined);
    const rest = REST_POS[node] ?? [0, 0, 0];

    if (hasPos) {
      const values: number[] = [];
      for (const sample of samples) {
        const dp = sample[node]?.pos ?? [0, 0, 0];
        values.push(rest[0] + dp[0], rest[1] + dp[1], rest[2] + dp[2]);
      }
      tracks.push(new THREE.VectorKeyframeTrack(`${node}.position`, times, values));
    }

    if (hasRot) {
      const values: number[] = [];
      for (const sample of samples) {
        const dr = sample[node]?.rot ?? [0, 0, 0];
        euler.set(dr[0], dr[1], dr[2], "YXZ");
        quat.setFromEuler(euler);
        values.push(quat.x, quat.y, quat.z, quat.w);
      }
      tracks.push(new THREE.QuaternionKeyframeTrack(`${node}.quaternion`, times, values));
    }
  }

  return new THREE.AnimationClip(name, duration, tracks);
}

function smooth(x: number): number {
  const k = THREE.MathUtils.clamp(x, 0, 1);
  return k * k * (3 - 2 * k);
}

function pulse(t: number, start: number, peak: number, end: number): number {
  if (t <= start || t >= end) return 0;
  if (t <= peak) return smooth((t - start) / Math.max(1e-5, peak - start));
  return 1 - smooth((t - peak) / Math.max(1e-5, end - peak));
}

export function createRedDragonClips(): THREE.AnimationClip[] {
  const TAU = Math.PI * 2;

  // 1. Idle_A — Respiração majestosa, asas vivas e cauda em onda contínua
  const idleA = sampleClip("Idle_A", 2.4, (t) => {
    const breath = Math.sin(t * TAU);
    const sway = Math.sin(t * TAU - 0.5);
    const wingLag = Math.sin(t * TAU - 0.85);
    return {
      Dragon_Core: {
        pos: [0, breath * 0.012, 0],
        rot: [breath * 0.025, sway * 0.02, 0],
      },
      Dragon_NeckBase: { rot: [-breath * 0.045, sway * 0.045, 0] },
      Dragon_NeckMid: { rot: [breath * 0.03, sway * 0.06, 0] },
      Dragon_Head: { rot: [breath * 0.04, Math.sin(t * TAU + 0.3) * 0.09, 0] },
      Dragon_Jaw: { rot: [0.06 + Math.max(0, breath) * 0.07, 0, 0] },
      Dragon_Wing_L: { rot: [0.03 + breath * 0.05, -0.05 - breath * 0.04, breath * 0.075] },
      Dragon_OuterWing_L: { rot: [0, -0.04, wingLag * 0.09] },
      Dragon_Wing_R: { rot: [0.03 + breath * 0.05, 0.05 + breath * 0.04, -breath * 0.075] },
      Dragon_OuterWing_R: { rot: [0, 0.04, -wingLag * 0.09] },
      Dragon_Tail_1: { rot: [breath * 0.02, Math.sin(t * TAU) * 0.09, 0] },
      Dragon_Tail_2: { rot: [0, Math.sin(t * TAU - 0.9) * 0.14, 0] },
      Dragon_Tail_3: { rot: [0, Math.sin(t * TAU - 1.8) * 0.20, 0] },
    };
  });

  // 2. Idle_B — Postura de ameaça / rugido (espelha Idle_B do KayKit General)
  const idleB = sampleClip("Idle_B", 2.6, (t) => {
    const roar = pulse(t, 0.15, 0.45, 0.88);
    const tremor = roar * Math.sin(t * TAU * 7) * 0.03;
    const wingFlare = pulse(t, 0.12, 0.42, 0.92);
    return {
      Dragon_Core: {
        pos: [0, roar * 0.055, -roar * 0.02],
        rot: [-roar * 0.2, 0, tremor * 0.5],
      },
      Dragon_NeckBase: { rot: [-roar * 0.22, tremor, 0] },
      Dragon_NeckMid: { rot: [-roar * 0.14, -tremor, 0] },
      Dragon_Head: { rot: [-roar * 0.24, Math.sin(t * TAU * 2) * roar * 0.12, tremor] },
      Dragon_Jaw: { rot: [0.06 + roar * 0.68, 0, 0] },
      Dragon_Wing_L: { rot: [-wingFlare * 0.18, -wingFlare * 0.35, wingFlare * 0.46] },
      Dragon_OuterWing_L: { rot: [0, -wingFlare * 0.15, wingFlare * 0.32] },
      Dragon_Wing_R: { rot: [-wingFlare * 0.18, wingFlare * 0.35, -wingFlare * 0.46] },
      Dragon_OuterWing_R: { rot: [0, wingFlare * 0.15, -wingFlare * 0.32] },
      Dragon_Leg_FL: { rot: [roar * 0.2, 0, 0] },
      Dragon_Leg_FR: { rot: [roar * 0.2, 0, 0] },
      Dragon_Leg_BL: { rot: [roar * 0.18, 0, 0] },
      Dragon_Leg_BR: { rot: [roar * 0.18, 0, 0] },
      Dragon_Tail_1: { rot: [roar * 0.14, Math.sin(t * TAU * 2) * 0.18, 0] },
      Dragon_Tail_2: { rot: [0, Math.sin(t * TAU * 2 - 0.8) * 0.26, 0] },
      Dragon_Tail_3: { rot: [0, Math.sin(t * TAU * 2 - 1.6) * 0.34, 0] },
    };
  });

  // 3. Walking_A — Marcha quadrúpede pesada no lugar (compatível com BoardScene!)
  const walkingA = sampleClip("Walking_A", 1.2, (t) => {
    const a = Math.sin(t * TAU);
    const b = Math.sin(t * TAU + Math.PI);
    const liftA = Math.max(0, Math.cos(t * TAU));
    const liftB = Math.max(0, Math.cos(t * TAU + Math.PI));
    const bob = Math.abs(Math.sin(t * TAU)) * 0.025;
    return {
      Dragon_Core: {
        pos: [a * 0.015, bob, 0],
        rot: [0.04 + Math.cos(t * TAU * 2) * 0.025, a * 0.055, -a * 0.045],
      },
      Dragon_NeckBase: { rot: [0.06 - bob * 1.4, -a * 0.05, 0] },
      Dragon_NeckMid: { rot: [-0.04, -a * 0.04, 0] },
      Dragon_Head: { rot: [-0.03, a * 0.04, 0] },
      Dragon_Jaw: { rot: [0.08 + bob * 1.2, 0, 0] },
      // Par diagonal 1: FL + BR
      Dragon_Leg_FL: { rot: [a * 0.42 - liftA * 0.14, 0, 0] },
      Dragon_Forearm_FL: { rot: [liftA * 0.45 - Math.max(0, -a) * 0.12, 0, 0] },
      Dragon_Leg_BR: { rot: [a * 0.38 - liftA * 0.12, 0, 0] },
      Dragon_Shin_BR: { rot: [-liftA * 0.36, 0, 0] },
      // Par diagonal 2: FR + BL
      Dragon_Leg_FR: { rot: [b * 0.42 - liftB * 0.14, 0, 0] },
      Dragon_Forearm_FR: { rot: [liftB * 0.45 - Math.max(0, -b) * 0.12, 0, 0] },
      Dragon_Leg_BL: { rot: [b * 0.38 - liftB * 0.12, 0, 0] },
      Dragon_Shin_BL: { rot: [-liftB * 0.36, 0, 0] },
      // Asas balançam no ritmo da marcha
      Dragon_Wing_L: { rot: [0.08, -0.14, 0.04 + Math.sin(t * TAU * 2) * 0.08] },
      Dragon_OuterWing_L: { rot: [0, -0.12, Math.sin(t * TAU * 2 - 0.7) * 0.1] },
      Dragon_Wing_R: { rot: [0.08, 0.14, -0.04 - Math.sin(t * TAU * 2) * 0.08] },
      Dragon_OuterWing_R: { rot: [0, 0.12, -Math.sin(t * TAU * 2 - 0.7) * 0.1] },
      // Cauda em contrapeso
      Dragon_Tail_1: { rot: [0.04, -a * 0.16, 0] },
      Dragon_Tail_2: { rot: [0, -Math.sin(t * TAU - 0.8) * 0.22, 0] },
      Dragon_Tail_3: { rot: [0, -Math.sin(t * TAU - 1.6) * 0.28, 0] },
    };
  });

  // 4. Running_A — Investida com batida forte de asas (padrão KayKit MovementBasic)
  const runningA = sampleClip("Running_A", 0.82, (t) => {
    const s = Math.sin(t * TAU);
    const c = Math.cos(t * TAU);
    const flap = Math.sin(t * TAU - 0.4);
    const outerFlap = Math.sin(t * TAU - 1.15);
    return {
      Dragon_Core: {
        pos: [0, 0.045 + s * 0.055, 0],
        rot: [0.12 - c * 0.12, 0, 0],
      },
      Dragon_NeckBase: { rot: [0.18 + c * 0.08, 0, 0] },
      Dragon_NeckMid: { rot: [0.08, 0, 0] },
      Dragon_Head: { rot: [-0.14, 0, 0] },
      Dragon_Jaw: { rot: [0.24 + Math.max(0, s) * 0.2, 0, 0] },
      Dragon_Leg_FL: { rot: [s * 0.58, 0, 0] },
      Dragon_Forearm_FL: { rot: [Math.max(0, c) * 0.55, 0, 0] },
      Dragon_Leg_FR: { rot: [Math.sin(t * TAU + 0.35) * 0.58, 0, 0] },
      Dragon_Forearm_FR: { rot: [Math.max(0, Math.cos(t * TAU + 0.35)) * 0.55, 0, 0] },
      Dragon_Leg_BL: { rot: [-s * 0.54, 0, 0] },
      Dragon_Shin_BL: { rot: [-Math.max(0, -c) * 0.45, 0, 0] },
      Dragon_Leg_BR: { rot: [-Math.sin(t * TAU + 0.35) * 0.54, 0, 0] },
      Dragon_Shin_BR: { rot: [-Math.max(0, -Math.cos(t * TAU + 0.35)) * 0.45, 0, 0] },
      Dragon_Wing_L: { rot: [-0.1 + flap * 0.15, -0.1, 0.15 + flap * 0.55] },
      Dragon_OuterWing_L: { rot: [0, 0, outerFlap * 0.48] },
      Dragon_Wing_R: { rot: [-0.1 + flap * 0.15, 0.1, -0.15 - flap * 0.55] },
      Dragon_OuterWing_R: { rot: [0, 0, -outerFlap * 0.48] },
      Dragon_Tail_1: { rot: [c * 0.16, Math.sin(t * TAU) * 0.08, 0] },
      Dragon_Tail_2: { rot: [Math.cos(t * TAU - 0.8) * 0.18, 0, 0] },
      Dragon_Tail_3: { rot: [Math.cos(t * TAU - 1.6) * 0.22, 0, 0] },
    };
  });

  // 5. Dragon_Bite — Bote rápido e mordida feroz (ataque primário do Dragão Vermelho)
  const bite = sampleClip("Dragon_Bite", 0.95, (t) => {
    const coil = pulse(t, 0.0, 0.26, 0.48);
    const lunge = pulse(t, 0.30, 0.52, 0.92);
    const openJaw = pulse(t, 0.12, 0.42, 0.54);
    const shake = pulse(t, 0.52, 0.65, 0.82) * Math.sin(t * TAU * 8) * 0.14;
    return {
      Dragon_Core: {
        pos: [0, coil * 0.03 - lunge * 0.02, -coil * 0.06 + lunge * 0.11],
        rot: [-coil * 0.16 + lunge * 0.16, shake * 0.35, 0],
      },
      Dragon_NeckBase: { rot: [-coil * 0.42 + lunge * 0.45, shake * 0.5, 0] },
      Dragon_NeckMid: { rot: [-coil * 0.22 + lunge * 0.32, shake * 0.6, 0] },
      Dragon_Head: { rot: [coil * 0.14 - lunge * 0.18, shake, shake * 0.4] },
      Dragon_Jaw: { rot: [0.05 + openJaw * 0.72, 0, 0] },
      Dragon_Wing_L: { rot: [-coil * 0.15 + lunge * 0.12, -0.22 * (coil + lunge * 0.6), coil * 0.35 + lunge * 0.22] },
      Dragon_OuterWing_L: { rot: [0, 0, coil * 0.25 + lunge * 0.18] },
      Dragon_Wing_R: { rot: [-coil * 0.15 + lunge * 0.12, 0.22 * (coil + lunge * 0.6), -coil * 0.35 - lunge * 0.22] },
      Dragon_OuterWing_R: { rot: [0, 0, -coil * 0.25 - lunge * 0.18] },
      Dragon_Leg_FL: { rot: [-lunge * 0.22, 0, 0] },
      Dragon_Leg_FR: { rot: [-lunge * 0.22, 0, 0] },
      Dragon_Tail_1: { rot: [lunge * 0.18, -shake * 0.5, 0] },
      Dragon_Tail_2: { rot: [lunge * 0.14, -shake * 0.7, 0] },
      Dragon_Tail_3: { rot: [0, -shake, 0] },
    };
  });

  // 6. Dragon_Claw — Ergue o tronco e desfere rasgão pesado com a garra dianteira
  const claw = sampleClip("Dragon_Claw", 0.96, (t) => {
    const rear = pulse(t, 0.0, 0.34, 0.88);
    const windup = pulse(t, 0.04, 0.34, 0.52);
    const slash = pulse(t, 0.38, 0.58, 0.90);
    return {
      Dragon_Core: {
        pos: [0, rear * 0.075, -windup * 0.04 + slash * 0.07],
        rot: [-rear * 0.26 + slash * 0.14, -windup * 0.24 + slash * 0.32, 0],
      },
      Dragon_NeckBase: { rot: [rear * 0.12, windup * 0.14 - slash * 0.18, 0] },
      Dragon_Head: { rot: [0.06, windup * 0.12 - slash * 0.12, 0] },
      Dragon_Jaw: { rot: [0.06 + (windup + slash) * 0.32, 0, 0] },
      Dragon_Leg_FR: {
        rot: [-windup * 1.05 + slash * 0.75, -windup * 0.28 + slash * 0.55, windup * 0.42 - slash * 0.32],
      },
      Dragon_Forearm_FR: { rot: [windup * 0.65 - slash * 0.35, 0, 0] },
      Dragon_Leg_FL: { rot: [rear * 0.22, 0, 0] },
      Dragon_Leg_BL: { rot: [rear * 0.22, 0, 0] },
      Dragon_Leg_BR: { rot: [rear * 0.24, 0, 0] },
      Dragon_Wing_L: { rot: [-rear * 0.1, -rear * 0.25, rear * 0.42] },
      Dragon_OuterWing_L: { rot: [0, 0, rear * 0.25] },
      Dragon_Wing_R: { rot: [-rear * 0.14, rear * 0.3, -rear * 0.45] },
      Dragon_OuterWing_R: { rot: [0, 0, -rear * 0.28] },
      Dragon_Tail_1: { rot: [rear * 0.22, windup * 0.2 - slash * 0.3, 0] },
      Dragon_Tail_2: { rot: [0, windup * 0.3 - slash * 0.4, 0] },
    };
  });

  // 7. Dragon_Tail_Slap — Chicotada pesada com os 3 segmentos da cauda em onda
  const tailSlap = sampleClip("Dragon_Tail_Slap", 1.05, (t) => {
    const wind = pulse(t, 0.0, 0.28, 0.5);
    const whip1 = pulse(t, 0.28, 0.54, 0.94);
    const whip2 = pulse(t, 0.34, 0.60, 0.96);
    const whip3 = pulse(t, 0.40, 0.66, 0.98);
    return {
      Dragon_Core: {
        pos: [0, whip1 * 0.02, 0],
        rot: [0.05, -wind * 0.35 + whip1 * 0.52, -whip1 * 0.08],
      },
      Dragon_NeckBase: { rot: [0, wind * 0.22 - whip1 * 0.35, 0] },
      Dragon_Head: { rot: [0, wind * 0.18 - whip1 * 0.28, 0] },
      Dragon_Jaw: { rot: [0.06 + whip1 * 0.34, 0, 0] },
      Dragon_Wing_L: { rot: [0, -whip1 * 0.25, (wind + whip1) * 0.28] },
      Dragon_Wing_R: { rot: [0, whip1 * 0.25, -(wind + whip1) * 0.28] },
      Dragon_Tail_1: { rot: [whip1 * 0.14, -wind * 0.55 + whip1 * 0.85, 0] },
      Dragon_Tail_2: { rot: [whip2 * 0.1, -wind * 0.65 + whip2 * 1.05, 0] },
      Dragon_Tail_3: { rot: [0, -wind * 0.55 + whip3 * 1.15, 0] },
    };
  });

  // 8. Dragon_Breath — Inspira erguendo as asas e dispara cone de fogo a partir de t ≈ 0.39 (650ms)
  const breath = sampleClip("Dragon_Breath", 1.65, (t) => {
    const inhale = pulse(t, 0.0, 0.32, 0.48);
    const blast = pulse(t, 0.34, 0.55, 0.88);
    const sweep = blast * Math.sin(((t - 0.34) / 0.54) * Math.PI * 2) * 0.26;
    const flutter = blast * Math.sin(t * TAU * 10) * 0.025;
    return {
      Dragon_Core: {
        pos: [0, inhale * 0.075 + blast * 0.02, -inhale * 0.05 + blast * 0.06],
        rot: [-inhale * 0.26 + blast * 0.1, sweep * 0.3, 0],
      },
      Dragon_NeckBase: { rot: [-inhale * 0.38 + blast * 0.26, sweep * 0.55, 0] },
      Dragon_NeckMid: { rot: [-inhale * 0.26 + blast * 0.2, sweep * 0.7, 0] },
      Dragon_Head: { rot: [-inhale * 0.3 + blast * 0.08 + flutter, sweep * 0.85, 0] },
      Dragon_Jaw: { rot: [0.06 + inhale * 0.28 + blast * 0.78, 0, 0] },
      Dragon_Wing_L: {
        rot: [-inhale * 0.22 + blast * 0.12, -inhale * 0.38 - blast * 0.28, inhale * 0.52 + blast * 0.36 + flutter],
      },
      Dragon_OuterWing_L: { rot: [0, -blast * 0.15, inhale * 0.35 + blast * 0.24] },
      Dragon_Wing_R: {
        rot: [-inhale * 0.22 + blast * 0.12, inhale * 0.38 + blast * 0.28, -inhale * 0.52 - blast * 0.36 - flutter],
      },
      Dragon_OuterWing_R: { rot: [0, blast * 0.15, -inhale * 0.35 - blast * 0.24] },
      Dragon_Leg_FL: { rot: [inhale * 0.24 - blast * 0.1, 0, 0] },
      Dragon_Leg_FR: { rot: [inhale * 0.24 - blast * 0.1, 0, 0] },
      Dragon_Leg_BL: { rot: [inhale * 0.22, 0, 0] },
      Dragon_Leg_BR: { rot: [inhale * 0.22, 0, 0] },
      Dragon_Tail_1: { rot: [inhale * 0.18 + blast * 0.14, -sweep * 0.45, 0] },
      Dragon_Tail_2: { rot: [0, -sweep * 0.65, 0] },
      Dragon_Tail_3: { rot: [0, -sweep * 0.8, 0] },
    };
  });

  // 9. Hit_A — Recuo imediato ao sofrer dano (padrão KayKit General)
  const hitA = sampleClip("Hit_A", 0.55, (t) => {
    const k = pulse(t, 0.0, 0.28, 1.0);
    return {
      Dragon_Core: {
        pos: [0, k * 0.025, -k * 0.09],
        rot: [-k * 0.22, k * 0.14, -k * 0.1],
      },
      Dragon_NeckBase: { rot: [-k * 0.3, k * 0.24, 0] },
      Dragon_Head: { rot: [-k * 0.28, k * 0.3, -k * 0.2] },
      Dragon_Jaw: { rot: [0.06 + k * 0.55, 0, 0] },
      Dragon_Wing_L: { rot: [-k * 0.15, -k * 0.28, k * 0.44] },
      Dragon_OuterWing_L: { rot: [0, 0, k * 0.3] },
      Dragon_Wing_R: { rot: [-k * 0.15, k * 0.28, -k * 0.44] },
      Dragon_OuterWing_R: { rot: [0, 0, -k * 0.3] },
      Dragon_Tail_1: { rot: [k * 0.18, -k * 0.22, 0] },
    };
  });

  // 10. Dodge_Backward — Esquiva defensiva com asas fechando à frente (padrão KayKit MovementAdvanced)
  const dodge = sampleClip("Dodge_Backward", 0.65, (t) => {
    const k = pulse(t, 0.0, 0.38, 1.0);
    return {
      Dragon_Core: {
        pos: [0, -k * 0.055, -k * 0.13],
        rot: [k * 0.14, 0, 0],
      },
      Dragon_NeckBase: { rot: [-k * 0.18, 0, 0] },
      Dragon_Head: { rot: [k * 0.14, 0, 0] },
      Dragon_Jaw: { rot: [0.06 + k * 0.26, 0, 0] },
      Dragon_Wing_L: { rot: [k * 0.24, k * 0.34, -k * 0.18] },
      Dragon_OuterWing_L: { rot: [0, k * 0.35, -k * 0.2] },
      Dragon_Wing_R: { rot: [k * 0.24, -k * 0.34, k * 0.18] },
      Dragon_OuterWing_R: { rot: [0, -k * 0.35, k * 0.2] },
      Dragon_Leg_FL: { rot: [-k * 0.32, 0, 0] },
      Dragon_Forearm_FL: { rot: [k * 0.48, 0, 0] },
      Dragon_Leg_FR: { rot: [-k * 0.32, 0, 0] },
      Dragon_Forearm_FR: { rot: [k * 0.48, 0, 0] },
      Dragon_Leg_BL: { rot: [k * 0.28, 0, 0] },
      Dragon_Leg_BR: { rot: [k * 0.28, 0, 0] },
    };
  });

  // 11. Death_A — Queda dramática e colapso final no chão (clamped no último quadro)
  const deathA = sampleClip("Death_A", 1.45, (t) => {
    const stagger = pulse(t, 0.0, 0.24, 0.46);
    const collapse = smooth((t - 0.26) / 0.64);
    const settle = smooth((t - 0.72) / 0.28);
    return {
      Dragon_Core: {
        pos: [0, stagger * 0.05 - collapse * 0.24, -stagger * 0.05 + collapse * 0.04],
        rot: [-stagger * 0.28 + collapse * 0.22, collapse * 0.12, collapse * 0.28],
      },
      Dragon_NeckBase: { rot: [-stagger * 0.32 + collapse * 0.58, collapse * 0.2, 0] },
      Dragon_NeckMid: { rot: [-stagger * 0.2 + collapse * 0.48, collapse * 0.18, 0] },
      Dragon_Head: { rot: [-stagger * 0.24 + collapse * 0.35, collapse * 0.22, collapse * 0.38] },
      Dragon_Jaw: { rot: [0.06 + stagger * 0.62 + collapse * 0.24 * (1 - settle * 0.4), 0, 0] },
      Dragon_Wing_L: {
        rot: [-stagger * 0.2 + collapse * 0.3, -stagger * 0.25 + collapse * 0.25, stagger * 0.45 - collapse * 0.85],
      },
      Dragon_OuterWing_L: { rot: [0, collapse * 0.22, stagger * 0.3 - collapse * 0.62] },
      Dragon_Wing_R: {
        rot: [-stagger * 0.2 + collapse * 0.25, stagger * 0.25 - collapse * 0.2, -stagger * 0.45 + collapse * 0.68],
      },
      Dragon_OuterWing_R: { rot: [0, -collapse * 0.22, -stagger * 0.3 + collapse * 0.55] },
      Dragon_Leg_FL: { rot: [-collapse * 0.82, 0, collapse * 0.55] },
      Dragon_Forearm_FL: { rot: [collapse * 0.55, 0, 0] },
      Dragon_Leg_FR: { rot: [-collapse * 0.75, 0, -collapse * 0.45] },
      Dragon_Forearm_FR: { rot: [collapse * 0.5, 0, 0] },
      Dragon_Leg_BL: { rot: [collapse * 0.78, 0, collapse * 0.45] },
      Dragon_Leg_BR: { rot: [collapse * 0.72, 0, -collapse * 0.42] },
      Dragon_Tail_1: { rot: [-collapse * 0.15, collapse * 0.26, 0] },
      Dragon_Tail_2: { rot: [-collapse * 0.08, collapse * 0.32, 0] },
      Dragon_Tail_3: { rot: [0, collapse * 0.24, 0] },
    };
  });

  return [
    idleA,
    idleB,
    walkingA,
    runningA,
    bite,
    claw,
    tailSlap,
    breath,
    hitA,
    dodge,
    deathA,
  ];
}
