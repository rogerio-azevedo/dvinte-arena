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
  diamondBladeGeometry,
  extrudeContour,
  limbLoft,
  loftGeometry,
  makeGroup,
  prim,
  taperedTubeGeometry,
} from "../lib/sculpt";

export interface BuiltMonster {
  id: string;
  name: string;
  fileName: string;
  root: THREE.Group;
  clips: THREE.AnimationClip[];
  spec: {
    size: "small" | "medium" | "large";
    footprint: string;
    targetHeight: number;
    boardScale: number;
    attackClip: string;
    impactCueMs: number;
    clips: {
      idle: string;
      walk: string;
      attack: string;
      hit: string;
      death: string;
    };
    notes: string;
  };
}

function buildSword(
  parent: THREE.Object3D,
  mats: {
    steel: THREE.Material;
    edge: THREE.Material;
    bronze: THREE.Material;
    darkBronze: THREE.Material;
    darkLeather: THREE.Material;
  },
): void {
  const sword = makeGroup(parent, "Espada_Capataz");

  // Empunhadura envolta em couro escuro (eixo +Y = da mão até a ponta da lâmina)
  addMesh(sword, "Empunhadura", prim.cyl(0.026, 0.03, 0.24, 10), mats.darkLeather, [0, -0.02, 0]);
  for (let i = 0; i < 4; i++) {
    addMesh(
      sword,
      `Volta_Couro_${i + 1}`,
      prim.torus(0.028, 0.0085, 6, 12),
      mats.darkBronze,
      [0, -0.095 + i * 0.048, 0],
      [Math.PI / 2, 0, 0],
    );
  }

  // Pomo facetado em bronze de guerra
  addMesh(sword, "Colar_Pomo", prim.cyl(0.034, 0.026, 0.032, 8), mats.bronze, [0, -0.15, 0]);
  addMesh(sword, "Pomo_Bronze", prim.octa(0.046, 0), mats.bronze, [0, -0.195, 0], [0, Math.PI / 4, 0], [1.1, 0.9, 0.85]);

  // Guarda cruzada angular militar (eixo ±X = plano dos gumes)
  const guardContour: Array<[number, number]> = [
    [-0.175, 0.028],
    [-0.14, 0.068],
    [-0.045, 0.052],
    [0.045, 0.052],
    [0.14, 0.068],
    [0.175, 0.028],
    [0.12, -0.008],
    [0.0, -0.024],
    [-0.12, -0.008],
  ];
  addMesh(
    sword,
    "Guarda_Bronze",
    extrudeContour(guardContour, 0.048, 0.007, 0.007, 2),
    mats.bronze,
    [0, 0.115, 0],
  );
  addMesh(
    sword,
    "Medalhao_Guarda",
    prim.octa(0.038, 0),
    mats.darkBronze,
    [0, 0.125, 0],
    [0, 0, Math.PI / 4],
    [1.1, 0.85, 1.0],
  );

  // Lâmina militar larga em seção diamante (spatha/falcione hobgoblin: dorso firme, gume -X cortante)
  const bladeGeo = diamondBladeGeometry(
    [
      { y: 0.145, backX: 0.044, edgeX: -0.05, halfZ: 0.02 },
      { y: 0.34, backX: 0.048, edgeX: -0.056, halfZ: 0.019 },
      { y: 0.58, backX: 0.052, edgeX: -0.066, halfZ: 0.017 },
      { y: 0.77, backX: 0.042, edgeX: -0.058, halfZ: 0.013 },
    ],
    [-0.008, 0.93, 0],
  );
  addMesh(sword, "Lamina_Aco", bladeGeo, mats.steel);

  // Friso de gume afiado ao longo da aresta de corte (-X) para leitura clara sob luz
  const edgeGeo = diamondBladeGeometry(
    [
      { y: 0.16, backX: -0.036, edgeX: -0.054, halfZ: 0.009 },
      { y: 0.36, backX: -0.041, edgeX: -0.06, halfZ: 0.0085 },
      { y: 0.59, backX: -0.049, edgeX: -0.07, halfZ: 0.0075 },
      { y: 0.77, backX: -0.043, edgeX: -0.061, halfZ: 0.006 },
    ],
    [-0.009, 0.932, 0],
  );
  addMesh(sword, "Gume_Lamina", edgeGeo, mats.edge);

  // Sulco/nervura central em bronze escurecido perto do ricasso
  addMesh(sword, "Ricasso_Central", prim.box(0.022, 0.36, 0.026), mats.darkBronze, [0.002, 0.36, 0]);
}

function buildShield(
  parent: THREE.Object3D,
  mats: {
    iron: THREE.Material;
    bronze: THREE.Material;
    darkBronze: THREE.Material;
    crimson: THREE.Material;
    darkLeather: THREE.Material;
  },
): void {
  // Em handslot.l (padrão KayKit), face frontal do escudo olha para +Z,
  // largura ±X, altura ±Y (compatível com Melee_Block e nossa guarda adaptada).
  const shield = makeGroup(parent, "Escudo_Capataz", [0, 0.02, 0.08]);

  // Corpo hexagonal/heater robusto em ferro escurecido
  const outerContour: Array<[number, number]> = [
    [-0.24, 0.31],
    [0.0, 0.35],
    [0.24, 0.31],
    [0.27, 0.04],
    [0.19, -0.22],
    [0.0, -0.36],
    [-0.19, -0.22],
    [-0.27, 0.04],
  ];
  // Moldura de bronze ligeiramente maior por trás/borda formando aro chanfrado
  const rimContour: Array<[number, number]> = outerContour.map(([x, y]) => [x * 1.07, y * 1.06]);
  addMesh(
    shield,
    "Moldura_Bronze_Escudo",
    extrudeContour(rimContour, 0.032, 0.008, 0.008, 2),
    mats.bronze,
    [0, 0, -0.006],
  );
  addMesh(
    shield,
    "Placa_Ferro_Escudo",
    extrudeContour(outerContour, 0.036, 0.007, 0.007, 2),
    mats.iron,
    [0, 0, 0.004],
  );

  // Faixa heráldica carmesim em V (insígnia do bando do Capataz)
  const chevron: Array<[number, number]> = [
    [-0.21, 0.14],
    [0.0, -0.08],
    [0.21, 0.14],
    [0.21, 0.02],
    [0.0, -0.2],
    [-0.21, 0.02],
  ];
  addMesh(
    shield,
    "Insignia_Carmesim",
    extrudeContour(chevron, 0.014, 0.003, 0.003, 1),
    mats.crimson,
    [0, 0.01, 0.024],
  );

  // Barras estruturais em bronze escurecido cruzando o escudo
  addMesh(shield, "Barra_Vertical_Escudo", prim.box(0.05, 0.62, 0.018), mats.darkBronze, [0, -0.01, 0.022]);
  addMesh(shield, "Barra_Horizontal_Escudo", prim.box(0.46, 0.05, 0.018), mats.darkBronze, [0, 0.04, 0.022]);

  // Bossa central cônica/abaloada em bronze com cravo central de ferro
  addMesh(
    shield,
    "Base_Bossa",
    prim.cyl(0.105, 0.125, 0.034, 12),
    mats.darkBronze,
    [0, 0.04, 0.032],
    [Math.PI / 2, 0, 0],
  );
  addMesh(
    shield,
    "Bossa_Bronze",
    prim.sphere(0.095, 12),
    mats.bronze,
    [0, 0.04, 0.045],
    [0, 0, 0],
    [1, 1, 0.62],
  );
  addMesh(
    shield,
    "Ponta_Bossa",
    prim.cone(0.036, 0.075, 8),
    mats.iron,
    [0, 0.04, 0.115],
    [Math.PI / 2, 0, 0],
  );

  // Rebites de bronze ao redor da borda
  const rivetPositions: Array<[number, number]> = [
    [-0.2, 0.27],
    [0.0, 0.31],
    [0.2, 0.27],
    [0.235, 0.04],
    [0.16, -0.19],
    [0.0, -0.31],
    [-0.16, -0.19],
    [-0.235, 0.04],
  ];
  rivetPositions.forEach(([rx, ry], idx) => {
    addMesh(shield, `Rebite_Escudo_${idx + 1}`, prim.sphere(0.015, 8), mats.bronze, [rx, ry, 0.029]);
  });

  // Alça traseira e braçadeira de couro
  addMesh(shield, "Alca_Traseira", prim.box(0.04, 0.18, 0.045), mats.darkLeather, [0, 0.0, -0.04]);
  addMesh(shield, "Correia_Antebraco", prim.box(0.14, 0.04, 0.03), mats.darkLeather, [0, -0.06, -0.032]);
}

function buildHobgoblinBody(rig: THREE.Group): void {
  const skin = makeMat("Pele terracota", 0xa85535, { rough: 0.86 });
  const skinShade = makeMat("Pele sombreada", 0x6b2f1c, { rough: 0.88 });
  const skinLight = makeMat("Pele realce", 0xc9734e, { rough: 0.84 });
  const earInner = makeMat("Interior orelha", 0x7a342a, { rough: 0.88 });
  const socket = makeMat("Órbita escura", 0x1b100c, { rough: 0.9 });
  const eyeAmber = makeMat("Olho âmbar", 0xf28d18, {
    rough: 0.4,
    emissive: 0x7c3400,
    emissiveIntensity: 0.45,
  });
  const pupil = makeMat("Pupila", 0x120906, { rough: 0.35 });
  const tusk = makeMat("Marfim gasto", 0xdac69c, { rough: 0.8 });
  const leather = makeMat("Couro endurecido", 0x422618, { rough: 0.86 });
  const darkLeather = makeMat("Couro escuro", 0x22140d, { rough: 0.88 });
  const crimson = makeMat("Túnica carmesim", 0x82201b, { rough: 0.86 });
  const darkCrimson = makeMat("Carmesim escuro", 0x4e1210, { rough: 0.88 });
  const bronze = makeMat("Bronze de guerra", 0xb87b33, { rough: 0.52, metal: 0.48 });
  const darkBronze = makeMat("Bronze escurecido", 0x6e451a, { rough: 0.62, metal: 0.4 });
  const iron = makeMat("Ferro escurecido", 0x333b44, { rough: 0.56, metal: 0.46 });
  const steel = makeMat("Aço da lâmina", 0x9aaab3, { rough: 0.4, metal: 0.64 });
  const edge = makeMat("Gume vivo", 0xd3dfe5, { rough: 0.3, metal: 0.74 });

  // === HIPS (quadril corpulento, cinturão de capataz, escarcelas e aba carmesim) ===
  const hips = getBone(rig, "hips");
  addMesh(
    hips,
    "Quadril_Blindado",
    loftGeometry(
      [
        { center: [0, -0.05, 0], rx: 0.25, ry: 0.165 },
        { center: [0, 0.08, 0.005], rx: 0.29, ry: 0.19 },
        { center: [0, 0.22, 0.01], rx: 0.285, ry: 0.185 },
      ],
      14,
      "y",
    ),
    darkLeather,
  );
  // Cinturão largo com placas de bronze e fivela octogonal do Capataz
  addMesh(
    hips,
    "Cinturao_Capataz",
    loftGeometry(
      [
        { center: [0, 0.145, 0.01], rx: 0.305, ry: 0.2 },
        { center: [0, 0.235, 0.01], rx: 0.31, ry: 0.205 },
      ],
      16,
      "y",
    ),
    leather,
  );
  addMesh(hips, "Borda_Sup_Cinto", prim.torus(0.245, 0.014, 6, 18), bronze, [0, 0.23, 0.01], [Math.PI / 2, 0, 0], [1.26, 0.84, 1]);
  addMesh(hips, "Fivela_Capataz", extrudeContour([
    [-0.075, 0.055], [0.075, 0.055], [0.095, 0.0], [0.075, -0.055], [-0.075, -0.055], [-0.095, 0.0],
  ], 0.026, 0.005, 0.005, 1), bronze, [0, 0.19, 0.215]);
  addMesh(hips, "Centro_Fivela", prim.box(0.068, 0.048, 0.022), iron, [0, 0.19, 0.224]);
  addMesh(hips, "Cravo_Fivela", prim.sphere(0.016, 8), bronze, [0, 0.19, 0.238]);

  // Aba frontal carmesim (tabardo curto militar com barra de bronze)
  const tabardFront: Array<[number, number]> = [
    [-0.145, 0.14],
    [0.145, 0.14],
    [0.175, -0.12],
    [0.0, -0.21],
    [-0.175, -0.12],
  ];
  addMesh(hips, "Aba_Frontal_Carmesim", extrudeContour(tabardFront, 0.026, 0.005, 0.005, 1), crimson, [0, 0.01, 0.185], [0.08, 0, 0]);
  addMesh(hips, "Barra_Bronze_Tabardo", prim.box(0.24, 0.028, 0.032), bronze, [0, -0.07, 0.198], [0.08, 0, 0]);
  // Aba traseira
  addMesh(hips, "Aba_Traseira_Carmesim", extrudeContour(tabardFront, 0.026, 0.005, 0.005, 1), darkCrimson, [0, 0.02, -0.175], [-0.08, 0, 0]);

  // Escarcelas laterais (faulds) em couro e placas de bronze
  for (const sign of [-1, 1]) {
    const sideTag = sign > 0 ? "L" : "R";
    const tasset = makeGroup(hips, `Escarcela_${sideTag}`, [sign * 0.275, 0.07, 0.01], [0, 0, -sign * 0.16]);
    addMesh(tasset, `Couro_Escarcela_${sideTag}`, prim.box(0.055, 0.24, 0.25), leather);
    addMesh(tasset, `Placa_Sup_Escarcela_${sideTag}`, prim.box(0.068, 0.075, 0.22), bronze, [sign * 0.008, 0.06, 0]);
    addMesh(tasset, `Placa_Inf_Escarcela_${sideTag}`, prim.box(0.068, 0.075, 0.19), iron, [sign * 0.008, -0.045, 0]);
    addMesh(tasset, `Rebite_Escarcela_${sideTag}`, prim.sphere(0.016, 8), bronze, [sign * 0.044, -0.045, 0]);
  }
  // Bolsa tática no quadril traseiro direito
  addMesh(hips, "Bolsa_Capataz", prim.box(0.11, 0.12, 0.085), darkLeather, [-0.18, 0.12, -0.19], [0, -0.45, 0]);
  addMesh(hips, "Fecho_Bolsa", prim.box(0.04, 0.035, 0.025), bronze, [-0.19, 0.12, -0.23], [0, -0.45, 0]);

  // === SPINE (abdômen corpulento com cota de couro endurecido e faixas lamelares) ===
  const spine = getBone(rig, "spine");
  addMesh(
    spine,
    "Tronco_Inferior",
    loftGeometry(
      [
        { center: [0, -0.02, 0.005], rx: 0.275, ry: 0.185 },
        { center: [0, 0.14, 0.015], rx: 0.305, ry: 0.205 },
        { center: [0, 0.32, 0.018], rx: 0.325, ry: 0.215 },
      ],
      16,
      "y",
    ),
    leather,
  );
  // Lâminas lamelares abdominais em bronze escurecido e ferro
  for (let row = 0; row < 2; row++) {
    const y = 0.08 + row * 0.115;
    addMesh(
      spine,
      `Lamela_Abdominal_${row + 1}`,
      loftGeometry(
        [
          { center: [0, y - 0.04, 0.03], rx: 0.285 + row * 0.015, ry: 0.195 + row * 0.008 },
          { center: [0, y + 0.045, 0.032], rx: 0.295 + row * 0.015, ry: 0.2 + row * 0.008 },
        ],
        14,
        "y",
      ),
      row === 0 ? darkBronze : iron,
    );
  }

  // === CHEST (tórax largo de capataz, couraça de couro e bronze rebitada, gorjal) ===
  const chest = getBone(rig, "chest");
  addMesh(
    chest,
    "Torso_Corpulento",
    loftGeometry(
      [
        { center: [0, -0.1, 0.01], rx: 0.31, ry: 0.205 },
        { center: [0, 0.04, 0.02], rx: 0.35, ry: 0.23 },
        { center: [0, 0.17, 0.015], rx: 0.335, ry: 0.21 },
        { center: [0, 0.25, 0.0], rx: 0.21, ry: 0.155 },
      ],
      16,
      "y",
    ),
    leather,
  );

  // Peitoral principal lamelar em ferro escurecido + moldura de bronze
  const breastPlate: Array<[number, number]> = [
    [-0.25, 0.17],
    [-0.09, 0.19],
    [0.0, 0.145],
    [0.09, 0.19],
    [0.25, 0.17],
    [0.28, -0.02],
    [0.21, -0.13],
    [0.0, -0.16],
    [-0.21, -0.13],
    [-0.28, -0.02],
  ];
  addMesh(
    chest,
    "Couraca_Bronze_Moldura",
    extrudeContour(breastPlate.map(([x, y]) => [x * 1.07, y * 1.06]), 0.07, 0.012, 0.01, 2),
    bronze,
    [0, 0.04, 0.175],
  );
  addMesh(
    chest,
    "Couraca_Ferro_Centro",
    extrudeContour(breastPlate, 0.062, 0.01, 0.01, 2),
    iron,
    [0, 0.04, 0.19],
  );
  // Nervura central em bronze + 6 rebites no peitoral
  addMesh(chest, "Crista_Peitoral", prim.box(0.048, 0.28, 0.036), bronze, [0, 0.025, 0.228]);
  for (const [rx, ry] of [
    [-0.19, 0.12], [0.19, 0.12],
    [-0.21, -0.01], [0.21, -0.01],
    [-0.14, -0.105], [0.14, -0.105],
  ]) {
    addMesh(chest, "Rebite_Couraca", prim.sphere(0.017, 8), bronze, [rx, ry, 0.232]);
  }

  // Placa dorsal em ferro e bronze + manto curto carmesim sobre as costas (recuado sem z-fighting)
  addMesh(chest, "Placa_Dorsal", extrudeContour(breastPlate.map(([x, y]) => [x * 0.9, y * 0.88]), 0.05, 0.008, 0.008, 1), darkBronze, [0, 0.04, -0.175]);
  addMesh(
    chest,
    "Manto_Curto_Carmesim",
    extrudeContour([
      [-0.25, 0.21], [0.25, 0.21], [0.29, -0.24], [0.08, -0.32], [-0.14, -0.29], [-0.3, -0.2],
    ], 0.028, 0.006, 0.006, 1),
    crimson,
    [0, 0.015, -0.242],
    [0.14, 0, 0],
  );
  // Alças blindadas ligando peitoral às costas sobre os ombros
  for (const sign of [-1, 1]) {
    addMesh(chest, `Alca_Couraca_${sign > 0 ? "L" : "R"}`, prim.box(0.085, 0.055, 0.36), bronze, [sign * 0.165, 0.21, 0.0]);
  }

  // Gorjal blindado e pescoço grosso terracota
  addMesh(chest, "Gorjal_Bronze", prim.cyl(0.185, 0.245, 0.095, 14), bronze, [0, 0.205, 0.01]);
  addMesh(chest, "Pescoco_Grosso", prim.cyl(0.135, 0.155, 0.14, 12), skinShade, [0, 0.255, 0.01]);

  // === HEAD (cabeça autoral de Hobgoblin Capataz: traços goblinoides + elmo aberto de bronze/ferro + crista carmesim) ===
  const head = getBone(rig, "head");

  // Crânio mais firme/marcial que o goblin sucateiro, mas mantendo estrutura goblinoide distinta do orc
  addMesh(
    head,
    "Cranio_Hobgoblin",
    loftGeometry(
      [
        { center: [0, 0.0, 0.01], rx: 0.155, ry: 0.15 },
        { center: [0, 0.1, 0.015], rx: 0.185, ry: 0.175 },
        { center: [0, 0.21, 0.01], rx: 0.175, ry: 0.168 },
        { center: [0, 0.3, 0.0], rx: 0.125, ry: 0.125 },
      ],
      16,
      "y",
    ),
    skin,
  );
  // Maxilar e queixo disciplinado / orgânico (loft suave sem quinas quadradas)
  addMesh(
    head,
    "Maxilar",
    loftGeometry(
      [
        { center: [0, -0.015, 0.085], rx: 0.115, ry: 0.092 },
        { center: [0, 0.04, 0.095], rx: 0.142, ry: 0.11 },
        { center: [0, 0.105, 0.085], rx: 0.148, ry: 0.105 },
      ],
      14,
      "y",
    ),
    skin,
  );
  addMesh(head, "Queixo_Marcado", prim.sphere(0.084, 12), skinLight, [0, 0.008, 0.145], [0, 0, 0], [1.22, 0.72, 0.84]);

  // Maçãs do rosto angulares
  for (const sign of [-1, 1]) {
    addMesh(
      head,
      `Maca_Rosto_${sign > 0 ? "L" : "R"}`,
      prim.sphere(0.068, 10),
      skinLight,
      [sign * 0.115, 0.095, 0.128],
      [0, sign * 0.28, 0],
      [1.1, 0.78, 0.75],
    );
  }

  // Nariz goblinoide aquilino / marcado (traço de família com o goblin, mais largo e severo)
  addMesh(
    head,
    "Nariz_Goblinoide",
    loftGeometry(
      [
        { center: [0, 0.12, 0.16], rx: 0.042, ry: 0.032 },
        { center: [0, 0.092, 0.21], rx: 0.052, ry: 0.036 },
        { center: [0, 0.072, 0.24], rx: 0.034, ry: 0.026 },
      ],
      10,
      "z",
    ),
    skinLight,
  );
  addMesh(head, "Narina_L", prim.sphere(0.016, 8), skinShade, [0.028, 0.068, 0.218]);
  addMesh(head, "Narina_R", prim.sphere(0.016, 8), skinShade, [-0.028, 0.068, 0.218]);

  // Boca carrancuda + caninos inferiores discretos (não presas gigantes de orc!)
  addMesh(head, "Boca_Severa", prim.box(0.145, 0.022, 0.026), socket, [0, 0.032, 0.184]);
  addMesh(head, "Labio_Inferior", prim.box(0.12, 0.024, 0.035), skinShade, [0, 0.012, 0.18]);
  for (const sign of [-1, 1]) {
    addMesh(head, `Canino_${sign > 0 ? "L" : "R"}`, prim.cone(0.015, 0.05, 8), tusk, [sign * 0.056, 0.044, 0.188], [0.16, 0, -sign * 0.14]);
  }

  // Olhos âmbar ferozes sob arcada supraciliar forte
  for (const sign of [-1, 1]) {
    const tag = sign > 0 ? "L" : "R";
    addMesh(head, `Orbita_${tag}`, prim.sphere(0.044, 10), socket, [sign * 0.068, 0.132, 0.15], [0, 0, -sign * 0.15], [1.18, 0.72, 0.55]);
    addMesh(head, `Olho_${tag}`, prim.sphere(0.024, 10), eyeAmber, [sign * 0.068, 0.132, 0.174], [0, 0, 0], [1.08, 0.86, 0.65]);
    addMesh(head, `Pupila_${tag}`, prim.sphere(0.012, 8), pupil, [sign * 0.068, 0.132, 0.187], [0, 0, 0], [0.7, 1.0, 0.6]);
    addMesh(
      head,
      `Sobrancelha_${tag}`,
      prim.box(0.095, 0.034, 0.058),
      skinShade,
      [sign * 0.072, 0.168, 0.168],
      [0.12, -sign * 0.18, -sign * 0.24],
    );
  }

  // Orelhas pontudas longas e varridas para trás (assinatura goblinoide inconfundível!)
  for (const sign of [-1, 1]) {
    const tag = sign > 0 ? "L" : "R";
    const earOuter = taperedTubeGeometry(
      [
        [sign * 0.155, 0.11, 0.01],
        [sign * 0.245, 0.138, -0.025],
        [sign * 0.34, 0.175, -0.075],
        [sign * 0.405, 0.205, -0.115],
      ],
      [0.052, 0.044, 0.026, 0.008],
      10,
      8,
      0.52,
    );
    addMesh(head, `Orelha_Pontuda_${tag}`, earOuter, skin);
    const earScoop = taperedTubeGeometry(
      [
        [sign * 0.17, 0.112, 0.026],
        [sign * 0.25, 0.138, -0.004],
        [sign * 0.33, 0.168, -0.048],
      ],
      [0.028, 0.022, 0.01],
      8,
      6,
      0.45,
    );
    addMesh(head, `Interior_Orelha_${tag}`, earScoop, earInner);
  }
  // Argola de bronze na orelha esquerda
  addMesh(head, "Argola_Orelha", prim.torus(0.032, 0.008, 6, 12), bronze, [0.245, 0.095, -0.01], [0.2, 0.4, 0]);

  // Elmo Militar Aberto do Capataz (ferro escurecido + aro de bronze + protetor nasal + crista carmesim!)
  const helm = makeGroup(head, "Elmo_Capataz");
  addMesh(
    helm,
    "Calota_Elmo",
    loftGeometry(
      [
        { center: [0, 0.165, 0.005], rx: 0.205, ry: 0.195 },
        { center: [0, 0.23, 0.0], rx: 0.202, ry: 0.192 },
        { center: [0, 0.305, -0.005], rx: 0.162, ry: 0.158 },
        { center: [0, 0.355, -0.005], rx: 0.08, ry: 0.082 },
      ],
      16,
      "y",
    ),
    iron,
  );
  // Aro frontal/circular em bronze com rebites
  addMesh(
    helm,
    "Aro_Bronze_Elmo",
    prim.torus(0.198, 0.022, 8, 20),
    bronze,
    [0, 0.185, 0.006],
    [Math.PI / 2, 0, 0],
    [1.04, 0.99, 1],
  );
  // Protetor nasal vertical em bronze (não cobre olhos nem nariz inteiro)
  addMesh(helm, "Nasal_Elmo", prim.box(0.034, 0.125, 0.03), bronze, [0, 0.145, 0.202], [-0.14, 0, 0]);
  // Proteção de nuca escalonada traseira
  addMesh(helm, "Cobre_Nuca", prim.cyl(0.205, 0.228, 0.135, 14, ), iron, [0, 0.115, -0.045], [0.18, 0, 0], [0.95, 1, 0.85]);
  addMesh(helm, "Borda_Nuca_Bronze", prim.torus(0.205, 0.014, 6, 16), bronze, [0, 0.055, -0.055], [Math.PI / 2 + 0.18, 0, 0], [0.98, 0.82, 1]);
  // Proteções de bochecha em bronze (recuadas para valorizar rosto e orelhas!)
  for (const sign of [-1, 1]) {
    addMesh(
      helm,
      `Faceira_Elmo_${sign > 0 ? "L" : "R"}`,
      prim.box(0.032, 0.13, 0.105),
      bronze,
      [sign * 0.182, 0.1, 0.07],
      [0, -sign * 0.25, -sign * 0.12],
    );
  }
  // Suporte de bronze + crista de crina carmesim (identidade imediata de Capataz!)
  const crestBase: Array<[number, number]> = [
    [-0.14, 0.0], [0.12, 0.0], [0.14, 0.05], [-0.17, 0.055],
  ];
  addMesh(helm, "Base_Crista_Bronze", extrudeContour(crestBase, 0.036, 0.005, 0.005, 1), bronze, [0, 0.345, -0.005], [0, Math.PI / 2, 0]);
  const plumeContour: Array<[number, number]> = [
    [-0.16, 0.02],
    [-0.04, 0.155],
    [0.12, 0.16],
    [0.24, 0.06],
    [0.29, -0.09],
    [0.18, -0.14],
    [0.14, 0.02],
  ];
  addMesh(helm, "Crista_Carmesim", extrudeContour(plumeContour, 0.055, 0.012, 0.01, 2), crimson, [0, 0.365, -0.03], [0, Math.PI / 2, 0]);
  addMesh(helm, "Mecha_Crista", extrudeContour(plumeContour.map(([x, y]) => [x * 0.9, y * 0.72]), 0.068, 0.008, 0.008, 1), darkCrimson, [0, 0.355, -0.03], [0, Math.PI / 2, 0]);

  // === ARMS (membros musculosos, ombreiras blindadas de capataz, braçadeiras com bronze e punhos) ===
  for (const side of ["l", "r"] as const) {
    const isLeft = side === "l";
    const upper = getBone(rig, `upperarm.${side}`);
    const lower = getBone(rig, `lowerarm.${side}`);
    const wrist = getBone(rig, `wrist.${side}`);
    const hand = getBone(rig, `hand.${side}`);

    // Deltoide + braço grosso
    addMesh(upper, `Ombro_${side}`, prim.sphere(0.122, 12), skinShade, [0, 0.02, 0]);
    addMesh(upper, `Braco_${side}`, limbLoft(0.01, 0.255, 0.112, 0.122, 0.095), skin);

    // Ombreira blindada (esquerda pesada em 2 camadas para lado do escudo; direita compacta de ataque)
    const pauldron = makeGroup(upper, `Ombreira_Grupo_${side}`, [0, 0.04, 0]);
    if (isLeft) {
      addMesh(pauldron, "Ombreira_Ferro_L", prim.sphere(0.168, 12), iron, [0, 0.015, 0.045], [0, 0, 0], [0.98, 1.08, 0.85]);
      addMesh(pauldron, "Borda_Ombreira_L", prim.torus(0.155, 0.022, 6, 16), bronze, [0, 0.06, 0.025], [Math.PI / 2, 0, 0], [1.0, 0.9, 1]);
      addMesh(pauldron, "Lamela_Ombreira_L", prim.cyl(0.142, 0.156, 0.09, 12), darkBronze, [0, 0.115, 0.015]);
      addMesh(pauldron, "Crista_Ombreira_L", prim.box(0.045, 0.18, 0.06), bronze, [0, 0.02, 0.165]);
      addMesh(pauldron, "Rebite_Ombreira_L1", prim.sphere(0.018, 8), bronze, [-0.075, 0.06, 0.145]);
      addMesh(pauldron, "Rebite_Ombreira_L2", prim.sphere(0.018, 8), bronze, [0.075, 0.06, 0.145]);
    } else {
      addMesh(pauldron, "Ombreira_Couro_R", prim.sphere(0.148, 12), leather, [0, 0.015, 0.04], [0, 0, 0], [0.95, 1.02, 0.82]);
      addMesh(pauldron, "Placa_Ombreira_R", prim.sphere(0.135, 12), bronze, [0, 0.005, 0.065], [0, 0, 0], [0.85, 0.9, 0.65]);
      addMesh(pauldron, "Rebite_Ombreira_R", prim.sphere(0.018, 8), iron, [0, 0.01, 0.15]);
    }

    // Cotovelo + antebraço + braçadeira militar em couro e bronze
    addMesh(lower, `Cotovelo_${side}`, prim.sphere(0.095, 10), skinShade, [0, 0.01, 0]);
    addMesh(lower, `Antebraco_${side}`, limbLoft(0.0, 0.265, 0.095, 0.105, 0.082), skin);
    addMesh(lower, `Bracadeira_${side}`, prim.cyl(0.094, 0.108, 0.165, 12), darkLeather, [0, 0.16, 0]);
    addMesh(lower, `Placa_Bracadeira_${side}`, prim.cyl(0.099, 0.111, 0.095, 10), iron, [0, 0.16, 0.012], [0, 0, 0], [0.96, 1, 0.92]);
    addMesh(lower, `Aro_Bracadeira_1_${side}`, prim.torus(0.104, 0.013, 6, 14), bronze, [0, 0.095, 0], [Math.PI / 2, 0, 0]);
    addMesh(lower, `Aro_Bracadeira_2_${side}`, prim.torus(0.096, 0.013, 6, 14), bronze, [0, 0.225, 0], [Math.PI / 2, 0, 0]);

    // Pulso e punho cerrado robusto
    addMesh(wrist, `Pulso_${side}`, prim.sphere(0.075, 10), darkLeather, [0, 0.02, 0]);
    addMesh(hand, `Punho_${side}`, prim.box(0.155, 0.145, 0.115), skin, [0, 0.065, -0.025]);
    addMesh(hand, `Luva_Dorso_${side}`, prim.box(0.162, 0.115, 0.06), darkLeather, [0, 0.05, 0.015]);
    for (let k = -1; k <= 1; k++) {
      addMesh(hand, `Dedo_${side}_${k + 2}`, prim.sphere(0.026, 8), skinLight, [k * 0.042, 0.095, -0.068]);
    }
    addMesh(hand, `Polegar_${side}`, prim.capsule(0.024, 0.05), skin, [isLeft ? 0.07 : -0.07, 0.055, -0.062], [0.4, 0, isLeft ? -0.4 : 0.4]);
  }

  // === LEGS & BOOTS (pernas firmes, joelheiras de bronze, caneleiras de ferro e botas pesadas no chão y=0) ===
  for (const side of ["l", "r"] as const) {
    const upper = getBone(rig, `upperleg.${side}`);
    const lower = getBone(rig, `lowerleg.${side}`);

    addMesh(upper, `Coxa_${side}`, limbLoft(-0.02, 0.235, 0.142, 0.135, 0.112), darkCrimson);
    addMesh(upper, `Cobertura_Coxa_${side}`, prim.cyl(0.118, 0.142, 0.15, 10), leather, [0, 0.11, -0.015]);

    addMesh(lower, `Joelheira_${side}`, prim.sphere(0.105, 10), bronze, [0, 0.02, -0.035], [0, 0, 0], [0.95, 0.95, 0.85]);
    addMesh(lower, `Caneleira_Base_${side}`, limbLoft(0.0, 0.165, 0.104, 0.098, 0.086), darkLeather);
    addMesh(lower, `Greva_Ferro_${side}`, prim.cyl(0.092, 0.106, 0.125, 10), iron, [0, 0.085, -0.018]);
    addMesh(lower, `Aro_Greva_${side}`, prim.torus(0.096, 0.012, 6, 14), bronze, [0, 0.135, -0.008], [Math.PI / 2, 0, 0]);

    // Bota pesada construída em eixos mundiais (+Y cima, +Z frente), apoiada em y = 0.000!
    // Posição mundial do footl/footr é y = 0.149 -> sola local fica em y = -0.149!
    const boot = attachWorldAlignedGroup(rig, `foot.${side}`, `Bota_Grupo_${side}`);
    addMesh(boot, `Sola_Bota_${side}`, prim.box(0.195, 0.044, 0.305), darkLeather, [0, -0.127, 0.055]);
    addMesh(
      boot,
      `Corpo_Bota_${side}`,
      loftGeometry(
        [
          { center: [0, -0.105, 0.05], rx: 0.095, ry: 0.145 },
          { center: [0, -0.045, 0.035], rx: 0.092, ry: 0.125 },
          { center: [0, 0.025, 0.01], rx: 0.088, ry: 0.092 },
        ],
        12,
        "y",
      ),
      leather,
    );
    addMesh(boot, `Biqueira_Bronze_${side}`, prim.sphere(0.088, 10), bronze, [0, -0.085, 0.148], [0, 0, 0], [1.0, 0.68, 0.88]);
    addMesh(boot, `Fivela_Bota_${side}`, prim.box(0.042, 0.032, 0.025), bronze, [0, -0.01, 0.115]);
  }

  // === ARMAS NOS SLOTS REAIS DO RIG ===
  buildSword(getBone(rig, "handslot.r"), {
    steel,
    edge,
    bronze,
    darkBronze,
    darkLeather,
  });
  buildShield(getBone(rig, "handslot.l"), {
    iron,
    bronze,
    darkBronze,
    crimson,
    darkLeather,
  });
}

function buildHobgoblinClips(
  library: Map<string, THREE.AnimationClip>,
): THREE.AnimationClip[] {
  // 1. Idle_A: postura marcial corpulenta com escudo à frente/lateral e espada em guarda firme
  const idle = cloneClip(library, "Idle_A", "Idle_A");
  modifyBoneRotation(idle, "spine", (t) => [0.04 + 0.015 * Math.sin(t * Math.PI * 2), 0.08, 0]);
  modifyBoneRotation(idle, "chest", (t) => [0.03 + 0.02 * Math.sin(t * Math.PI * 2), -0.06, 0]);
  modifyBoneRotation(idle, "head", (t) => [-0.04, 0.04 * Math.sin(t * Math.PI * 2), 0]);
  // Braço esquerdo traz escudo em guarda protetora na frente-esquerda
  modifyBoneRotation(idle, "upperarm.l", (t) => [0.22, 0.42 + 0.03 * Math.sin(t * Math.PI * 2), -0.25]);
  modifyBoneRotation(idle, "lowerarm.l", () => [0.58, 0.0, 0.35]);
  modifyBoneRotation(idle, "handslot.l", () => [0.0, -0.35, -0.82]);
  // Braço direito segura espada pronta e ligeiramente afastada do corpo
  modifyBoneRotation(idle, "upperarm.r", (t) => [0.14, -0.18, 0.16 + 0.03 * Math.sin(t * Math.PI * 2)]);
  modifyBoneRotation(idle, "lowerarm.r", () => [0.28, 0.0, -0.15]);
  enforceZeroRootDrift(idle);

  // 2. Walking_A: marcha firme e pesada de capataz, escudo protegido na frente-esquerda
  const walk = cloneClip(library, "Walking_A", "Walking_A", { timeScale: 1.06 });
  modifyBoneRotation(walk, "spine", () => [0.07, 0.06, 0]);
  modifyBoneRotation(walk, "upperarm.l", (t) => [0.25, 0.48 + 0.08 * Math.sin(t * Math.PI * 2), -0.22]);
  modifyBoneRotation(walk, "lowerarm.l", () => [0.55, 0.0, 0.3]);
  modifyBoneRotation(walk, "handslot.l", () => [0.0, -0.32, -0.8]);
  modifyBoneRotation(walk, "upperarm.r", () => [0.1, -0.12, 0.14]);
  modifyBoneRotation(walk, "lowerarm.r", () => [0.22, 0, -0.1]);
  enforceZeroRootDrift(walk);

  // 3. Sword_Shield_Slash: ataque autoral de espada e escudo (derivado de Melee_1H_Attack_Chop)
  // Cue de impacto no ápice do corte descendente: ~460 ms (t ≈ 0.43 de 1.07 s)
  const attack = cloneClip(library, "Melee_1H_Attack_Chop", "Sword_Shield_Slash", { timeScale: 1.03 });
  modifyBoneRotation(attack, "upperarm.l", (t) => {
    const brace = Math.sin(Math.min(1, t / 0.55) * Math.PI);
    return [0.26 + 0.25 * brace, 0.45 + 0.28 * brace, -0.24 - 0.12 * brace];
  });
  modifyBoneRotation(attack, "lowerarm.l", (t) => {
    const brace = Math.sin(Math.min(1, t / 0.55) * Math.PI);
    return [0.58 + 0.22 * brace, 0.0, 0.34];
  });
  modifyBoneRotation(attack, "handslot.l", () => [0.0, -0.32, -0.82]);
  // Reforço de giro de tronco e corte decidido da espada
  modifyBoneRotation(attack, "chest", (t) => {
    const wind = Math.sin(Math.min(1, t / 0.36) * Math.PI) * (t < 0.36 ? 1 : 0);
    const strike = t >= 0.3 ? Math.sin(Math.min(1, (t - 0.3) / 0.45) * Math.PI) : 0;
    return [0.06 + 0.12 * strike - 0.06 * wind, -0.22 * wind + 0.24 * strike, 0];
  });
  modifyBonePosition(attack, "hips", (t, [x, y, z]) => {
    const lunge = Math.sin(Math.min(1, Math.max(0, (t - 0.24) / 0.44)) * Math.PI);
    return [x, y, z + 0.14 * lunge];
  });
  enforceZeroRootDrift(attack, { clampXZ: 0.24 });

  // 4. Hit_A: absorve golpe levantando brevemente o escudo e recuando sem drift
  const hit = cloneClip(library, "Hit_A", "Hit_A");
  modifyBoneRotation(hit, "upperarm.l", (t) => {
    const flinch = Math.sin(t * Math.PI);
    return [0.3 + 0.3 * flinch, 0.52 + 0.2 * flinch, -0.25];
  });
  modifyBoneRotation(hit, "lowerarm.l", () => [0.62, 0.0, 0.34]);
  modifyBoneRotation(hit, "handslot.l", () => [0.0, -0.32, -0.82]);
  enforceZeroRootDrift(hit, { clampXZ: 0.22 });

  // 5. Death_A: queda firme até o chão (mantém pose final no término)
  const death = cloneClip(library, "Death_A", "Death_A", { timeScale: 1.08 });
  modifyBoneRotation(death, "handslot.l", () => [0.0, -0.25, -0.7]);
  enforceZeroRootDrift(death, { isDeath: true });

  return [idle, walk, attack, hit, death];
}

export function buildHobgoblinCapataz(
  library: Map<string, THREE.AnimationClip>,
): BuiltMonster {
  const root = new THREE.Group();
  root.name = "Hobgoblin_Capataz";

  const rig = createKaykitMediumRig();
  root.add(rig);
  buildHobgoblinBody(rig);

  const clips = buildHobgoblinClips(library);

  return {
    id: "hobgoblin-capataz",
    name: "Hobgoblin Capataz",
    fileName: "hobgoblin-capataz.glb",
    root,
    clips,
    spec: {
      size: "medium",
      footprint: "Médio · 1×1",
      // SIZE_SPECS.medium.height = 0.90 -> 0.90 * 1.267 ≈ 1.14 u (ombros/cabeça no porte do Orc 1.053 u, com crista coroando em 1.14 u; claramente maior que Goblin 0.75 u)
      targetHeight: 1.14,
      boardScale: 1.267,
      attackClip: "Sword_Shield_Slash",
      impactCueMs: 630,
      clips: {
        idle: "Idle_A",
        walk: "Walking_A",
        attack: "Sword_Shield_Slash",
        hit: "Hit_A",
        death: "Death_A",
      },
      notes:
        "Cap. 2 (Moinho Abandonado): variante hobgoblin corpulenta e marcial em couro e bronze, elmo aberto com crista carmesim, espada militar e escudo hexagonal. Não é recolor do goblin sucateiro.",
    },
  };
}
