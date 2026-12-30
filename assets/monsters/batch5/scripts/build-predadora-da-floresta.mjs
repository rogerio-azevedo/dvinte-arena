/* Original DVinte art: Predadora da Floresta; geometry & animation authored procedurally.
 * Build the forest variants via node assets/monsters/aranhas/build.mjs.
 * The existing Aranha Gigante is a reference for fantasy proportions only. No copied mesh/rig/texture.
 */

import { morphs, sculptMorph } from "../../aranhas/morphs.mjs";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { createHash } from "node:crypto";
const require = createRequire(import.meta.url);
const threeRoot = process.env.THREE_ROOT || path.dirname(path.dirname(require.resolve("three")));
const T = await import(pathToFileURL(path.join(threeRoot, "build/three.module.js")));
const { GLTFExporter } = await import(
  pathToFileURL(path.join(threeRoot, "examples/jsm/exporters/GLTFExporter.js"))
);
const { GLTFLoader } = await import(
  pathToFileURL(path.join(threeRoot, "examples/jsm/loaders/GLTFLoader.js"))
);
globalThis.FileReader ??= class {
  readAsArrayBuffer(blob) {
    blob.arrayBuffer().then((x) => {
      this.result = x;
      this.onloadend();
    });
  }
};
const V = (...a) => new T.Vector3(...a);
const M = (name, color, opts = {}) =>
  new T.MeshStandardMaterial({ name, color, roughness: 0.84, flatShading: true, ...opts });
const { mergeGeometries, mergeVertices } = await import(
  pathToFileURL(path.join(threeRoot, "examples/jsm/utils/BufferGeometryUtils.js"))
);
export async function buildSpider({ id, label, monsterIds, targetHeight, cue, large }) {
  const size = id.replace("monstrous-spider-", "");
  const morph = morphs[size];
  const tiny = size === "tiny";
  const tracker = id === "monstrous-spider-small",
    queen = id === "tecela-das-raizes",
    scout = !large;
  const bark = M("Quitina verde pinho", 0x273f3f),
    shadow = M("Quitina azul petrólea", 0x15292c),
    moss = M("Musgo e carapaça antiga", 0x687b43),
    olive = M("Placa verde oliva", 0x48605a),
    brass = M("Bordas cobre oxidado", 0x9a7651),
    thorn = M("Espinhos marfim envelhecido", 0xd6be87),
    web = M("Linhas de seda", 0xd9d3ac),
    eye = M("Olhos safira dourada", 0xffd469, { emissive: 0xeba23a, emissiveIntensity: 0.42 }),
    fang = M("Presas osso pálido", 0xe3d2a5),
    fangTip = M("Ponta de quitina", 0xa1be58);
  const colors = morph
    ? morph.colors
    : tracker
      ? [0x192740, 0x11131f, 0x3f7786, 0x30506b, 0x902039, 0xffc08a, 0xe72b3b, 0xff6853]
      : queen
        ? [0x372035, 0x1b1126, 0xc13938, 0x75243d, 0xf2aa46, 0xffdfab, 0xffbc51, 0x6cfff4]
        : scout
          ? [0x373254, 0x1b172e, 0x79406a, 0x544475, 0xee7735, 0xffca67, 0xff872b, 0xff4325]
          : [0x1f4147, 0x11232e, 0x789b46, 0x417468, 0xc57e38, 0xffe1a4, 0xffdf80, 0xffbd2d];
  [bark, shadow, moss, olive, brass, thorn, web, eye].forEach((m, i) => m.color.setHex(colors[i]));
  eye.emissive.copy(eye.color);
  eye.emissiveIntensity = 0.7;
  const scene = new T.Scene();
  scene.name = id;
  const glint = M("Reflexo", 0xfff7de, { emissive: 0xfff7de });
  function group(parent, name, x = 0, y = 0, z = 0) {
    const n = new T.Group();
    n.name = name;
    n.position.set(x, y, z);
    parent.add(n);
    return n;
  }
  function mesh(p, name, g, m, v = [0, 0, 0], r = [0, 0, 0]) {
    const o = new T.Mesh(g, m);
    o.name = name;
    o.position.set(...v);
    o.rotation.set(...r);
    p.add(o);
    return o;
  }
  function ell(p, n, v, s, m, k = 10, r = [0, 0, 0]) {
    return mesh(p, n, new T.SphereGeometry(1, k, Math.max(5, Math.round(k * 0.6))).scale(...s), m, v, r);
  }
  function shaft(p, n, a, b, r1, r2, m, k = 6) {
    const av = V(...a),
      bv = V(...b),
      d = bv.clone().sub(av);
    const o = mesh(
      p,
      n,
      new T.CylinderGeometry(r2, r1, d.length(), k),
      m,
      av.addScaledVector(d, 0.5).toArray(),
    );
    o.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize());
    return o;
  }
  function horn(p, name, points, radii, m, k = 7) {
    // faceted tapered swept tube, normals and end caps
    const rings = points.map((v, i) => {
      const x = V(...v),
        v0 = V(...points[Math.max(0, i - 1)]),
        v1 = V(...points[Math.min(points.length - 1, i + 1)]),
        d = v1.sub(v0).normalize();
      const a = V(1, 0, 0).cross(d).normalize(),
        b = d.clone().cross(a),
        out = [];
      for (let j = 0; j < k; j++) {
        const th = (2 * Math.PI * j) / k;
        out.push(
          x
            .clone()
            .addScaledVector(a, Math.cos(th) * radii[i])
            .addScaledVector(b, Math.sin(th) * radii[i]),
        );
      }
      return out;
    });
    const pos = [],
      push = (...pts) => pts.forEach((p) => pos.push(...p.toArray()));
    for (let i = 1; i < rings.length; i++)
      for (let j = 0; j < k; j++) {
        const q = (j + 1) % k;
        push(rings[i - 1][j], rings[i - 1][q], rings[i][j], rings[i][j], rings[i - 1][q], rings[i][q]);
      }
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    return mesh(p, name, g, m);
  }
  const core = group(scene, "Pred_Core", 0, 0.48, 0);
  const belly = group(core, "Pred_Abdomen", 0, 0.015, -0.24);
  ell(core, "Cefalotorax pesado", [0, 0.02, 0.075], [0.265, 0.2, 0.3], bark, 12);
  ell(core, "Peitoral inferior", [0, -0.09, 0.1], [0.234, 0.137, 0.25], shadow, 10);
  // Dorsal shell and overlapping scales.
  ell(core, "Elmo de quitina", [0, 0.122, 0.1], [0.216, 0.13, 0.245], olive, 8, [0.08, 0, 0]);
  ell(core, "Cresta frontal", [0, 0.175, 0.24], [0.09, 0.095, 0.13], moss, 7, [-0.14, 0, 0]);
  ell(belly, "Abdomen volumoso", [0, 0.11, -0.22], [0.36, 0.32, 0.48], bark, 12, [0.1, 0, 0]);
  ell(belly, "Membrana ventral", [0, -0.063, -0.25], [0.31, 0.16, 0.385], shadow, 10);
  ell(belly, "Placa dorsal central", [0, 0.29, -0.25], [0.32, 0.205, 0.425], olive, 10, [0.13, 0, 0]);
  // Three shoulder-like pairs of interlocked, bevelled shell scales and forward swept thorns.
  if (morph) {
    sculptMorph(size, { belly, core, ell, horn, bark, shadow, olive, moss, thorn, brass, web });
  } else if (tracker) {
    // Smaller, compact silhouette with a pair of scarlet markings.
    belly.scale.set(0.88, 1, 0.71);
    for (const side of [-1, 1]) {
      ell(belly, "Casco", [side * 0.122, 0.368, -0.29], [0.22, 0.255, 0.343], bark, 10, [
        0.18,
        0,
        -side * 0.22,
      ]);
      ell(belly, "Sinal rubro", [side * 0.095, 0.566, -0.31], [0.088, 0.061, 0.215], web, 8, [
        0.18,
        side * 0.28,
        side * 0.23,
      ]);
      for (let i = 0; i < 3; i++)
        ell(belly, "Pinta", [side * 0.295, 0.44, -0.12 - i * 0.14], [0.035, 0.047, 0.048], thorn, 7);
      horn(
        core,
        "Tufo",
        [
          [side * 0.17, 0.08, 0.19],
          [side * 0.244, 0.152, 0.17],
          [side * 0.277, 0.221, 0.08],
        ],
        [0.06, 0.04, 0.002],
        moss,
      );
    }
  } else if (scout) {
    // Smooth teardrop abdomen and an amber broken diamond.
    ell(belly, "Escudo", [0, 0.29, -0.25], [0.329, 0.235, 0.43], bark, 12, [0.13, 0, 0]);
    for (const side of [-1, 1]) {
      for (let i = 0; i < 3; i++)
        horn(
          belly,
          "Lisera" + i,
          [
            [side * 0.15, 0.475 - i * 0.006, -0.07 - 0.14 * i],
            [side * 0.255, 0.385, -0.16 - 0.14 * i],
            [side * 0.325, 0.24, -0.2 - 0.14 * i],
          ],
          [0.029, 0.036, 0.004],
          i === 1 ? thorn : web,
        );
      horn(
        belly,
        "Losango",
        [
          [0, 0.484, -0.05],
          [side * 0.104, 0.515, -0.23],
          [0, 0.508, -0.39],
        ],
        [0.034, 0.045, 0.018],
        web,
      );
    }
    ell(belly, "Sinal", [0, 0.47, -0.5], [0.05, 0.04, 0.083], thorn, 7);
  } else
    for (let i = 0; i < 4; i++) {
      const z = -0.05 - i * 0.17,
        y = 0.29 + 0.09 * Math.sin(((i + 1) * Math.PI) / 5);
      ell(
        belly,
        "Placa cervical " + i,
        [0, y, z],
        [0.205 + 0.04 * Math.sin(i), 0.112, 0.16],
        i % 2 === 0 ? moss : olive,
        7,
        [i * 0.05, 0, 0],
      );
      for (const s of [-1, 1]) {
        ell(
          belly,
          "Escama flanco " + i + ":" + s,
          [s * (0.235 - 0.015 * i), y - 0.135, z - 0.055],
          [0.14, 0.11, 0.19],
          i % 2 === 0 ? olive : moss,
          7,
          [0.1, s * 0.3, s * 0.45],
        );
        horn(
          belly,
          "Espinho dorsal " + i + ":" + s,
          [
            [s * 0.23, y - 0.06, z],
            [s * (0.34 - 0.025 * i), y + 0.04, z - 0.055],
            [s * (0.38 - 0.025 * i), y + 0.14, z - 0.12],
          ],
          [0.072, 0.045, 0.002],
          thorn,
          6,
        );
        // creamy broken chevrons on the flank, readable from above
        shaft(
          belly,
          "Faixa clara " + i + ":" + s,
          [s * 0.19, y + 0.055, z + 0.03],
          [s * 0.085, y + 0.115, z - 0.04],
          0.017,
          0.018,
          web,
          5,
        );
      }
    }
  for (const s of [-1, 1]) {
    if (queen) {
      // Forked roots sweep back from the temples, with a smaller inner tine.
      horn(
        core,
        "Coroa",
        [
          [s * 0.14, 0.13, 0.16],
          [s * 0.24, 0.31, 0.1],
          [s * 0.29, 0.45, -0.06],
          [s * 0.23, 0.55, -0.18],
        ],
        [0.088, 0.067, 0.034, 0.002],
        thorn,
      );
      horn(
        core,
        "Ramo",
        [
          [s * 0.235, 0.3, 0.1],
          [s * 0.35, 0.38, 0.11],
          [s * 0.405, 0.49, 0.06],
        ],
        [0.052, 0.034, 0.001],
        brass,
      );
      for (let j = 0; j < 3; j++)
        horn(
          belly,
          "Raiz" + j,
          [
            [s * 0.15, 0.34, -0.1 - 0.17 * j],
            [s * 0.22, 0.5, -0.18 - 0.17 * j],
            [s * 0.17, 0.59, -0.29 - 0.17 * j],
          ],
          [0.07, 0.041, 0.001],
          thorn,
        );
    } else if (!scout)
      horn(
        core,
        "Chifre frontal " + s,
        [
          [s * 0.17, 0.125, 0.19],
          [s * 0.29, 0.23, 0.2],
          [s * 0.29, 0.28, 0.3],
        ],
        [0.06, 0.04, 0.002],
        thorn,
      );
    ell(core, "Máscara", [s * 0.11, 0.082, 0.293], [0.14, 0.104, 0.107], shadow, 9, [0, s * 0.33, 0]);
    ell(
      core,
      "Olho",
      [s * 0.093, 0.092, 0.38],
      tiny ? [0.084, 0.085, 0.091] : [0.061, 0.05, 0.041],
      eye,
      10,
      [0, s * 0.2, s * 0.32],
    );
    if (tiny) ell(core, "Pupila", [s * 0.087, 0.092, 0.446], [0.053, 0.063, 0.034], shadow, 12);
    ell(core, "Brilho", [s * 0.087, 0.106, tiny ? 0.481 : 0.419], [0.014, 0.014, 0.01], glint, 7);
    horn(
      core,
      "Sobrancelha",
      [
        [s * 0.015, 0.119, 0.403],
        [s * 0.121, 0.174, 0.363],
        [s * 0.234, 0.2, 0.271],
      ],
      [0.019, 0.034, 0.003],
      scout ? olive : brass,
    );
    for (let i = 0; i < 3; i++) {
      const x = s * (0.056 + 0.069 * i),
        y = 0.211 - 0.019 * i,
        z = 0.309 - 0.033 * i;
      ell(core, "Órbita", [x, y, z], [0.042, 0.043, 0.044], shadow, 8);
      ell(core, "Olho lateral", [x, y + 0.011, z + 0.023], [0.027, 0.028, 0.025], eye, 8);
    }
  }
  if (queen) {
    ell(core, "Diadema", [0, 0.26, 0.216], [0.088, 0.122, 0.08], brass, 6);
    ell(core, "Gema", [0, 0.28, 0.26], [0.059, 0.083, 0.06], eye, 6);
    for (let i = 0; i < 3; i++)
      ell(belly, "Gota" + i, [0, 0.513, -0.15 - i * 0.145], [0.045, 0.036, 0.064], eye, 6);
  }
  const fangs = [],
    palps = [];
  for (const s of [-1, 1]) {
    const f = group(core, "Fang_" + (s < 0 ? "R" : "L"), s * 0.086, -0.035, 0.333),
      p = group(core, "Palp_" + (s < 0 ? "R" : "L"), s * 0.192, -0.05, 0.26);
    ell(f, "Musculo quelicera", [0, -0.03, 0.052], [0.077, 0.076, 0.092], olive, 9);
    horn(
      f,
      "Presa curva",
      [
        [0, -0.025, 0.11],
        [s * 0.044, -0.075, 0.17],
        [s * 0.035, -0.153, 0.18],
        [-s * 0.032, -0.189, 0.135],
      ],
      [0.041, 0.037, 0.023, 0.003],
      fang,
      8,
    );
    horn(
      f,
      "Ponta verde",
      [
        [s * 0.035, -0.153, 0.18],
        [-s * 0.004, -0.187, 0.16],
        [-s * 0.032, -0.189, 0.135],
      ],
      [0.024, 0.012, 0.001],
      fangTip,
      7,
    );
    horn(
      p,
      "Pedipalpo",
      [
        [0, 0, 0],
        [s * 0.075, -0.035, 0.1],
        [s * 0.1, -0.09, 0.18],
        [s * 0.052, -0.16, 0.21],
      ],
      [0.045, 0.04, 0.029, 0.011],
      bark,
    );
    ell(p, "Articulacao do palpo", [s * 0.075, -0.035, 0.1], [0.048, 0.048, 0.05], moss, 7);
    f.scale.setScalar(morph?.fang ?? (queen ? 1.38 : 1.19));
    group(f, "Contact_" + (s < 0 ? "R" : "L"), s * 0.035, -0.153, 0.18);
    fangs.push([s, f]);
    palps.push([s, p]);
  }
  for (const s of [-1, 1])
    shaft(belly, "Fiandeira " + s, [s * 0.063, 0.02, -0.61], [s * 0.07, -0.045, -0.74], 0.055, 0.024, shadow);
  const legs = [];
  const rest = [
    // hip x,z, base foot x,z, lengths -- extended front and rear, broad middle.
    [0.18, 0.22, 0.67, 0.69, 0.48, 0.58],
    [0.23, 0.1, 0.89, 0.3, 0.52, 0.6],
    [0.24, -0.07, 0.88, -0.28, 0.52, 0.6],
    [0.19, -0.2, 0.65, -0.78, 0.51, 0.6],
  ];
  if (morph)
    for (const row of rest) {
      row[2] *= morph.stance;
      row[3] *= morph.stance;
    }
  for (const s of [-1, 1])
    for (let i = 0; i < 4; i++) {
      const [hx, hz, fx, fz, L, Mlen] = rest[i],
        tag = (s < 0 ? "R" : "L") + (i + 1),
        hip = group(core, "Leg_" + tag + "_Hip", s * hx, -0.025, hz),
        knee = group(hip, "Leg_" + tag + "_Knee", 0, L, 0);
      ell(hip, "Placa trocanter " + tag, [0, 0.075, 0], [0.087, 0.125, 0.078], olive, 8);
      shaft(hip, "Femur robusto " + tag, [0, 0.035, 0], [0, L, 0], 0.077, 0.049, bark, 8);
      ell(hip, "Armadura femur " + tag, [0, L * 0.4, -0.015], [0.09, L * 0.29, 0.063], moss, 7);
      ell(knee, "Patela " + tag, [0, 0.015, 0], [0.082, 0.077, 0.07], olive, 8);
      // angled spikes run along chitin. Local neutral projection is deliberately small, avoiding extra limb look.
      shaft(knee, "Espinho de junta " + tag, [0, 0.013, -0.045], [0, -0.025, -0.122], 0.038, 0.002, thorn, 6);
      shaft(knee, "Tibia " + tag, [0, 0, 0], [0, Mlen * 0.78, 0], 0.06, 0.033, shadow, 8);
      // Keep the thin tip separate so the knee spurs cannot inflate the board bounding box.
      shaft(
        group(knee, "Tarsus_" + tag),
        "Extremidade tibia " + tag,
        [0, Mlen * 0.6, 0],
        [0, Mlen, 0],
        0.039,
        0.013,
        bark,
        7,
      );
      ell(knee, "Anel tibial " + tag, [0, Mlen * 0.45, 0], [0.059, 0.044, 0.054], brass, 7);
      const foot = group(knee, "Leg_" + tag + "_Foot", 0, Mlen, 0);
      ell(foot, "Pata " + tag, [0, 0, 0], [0.038, 0.038, 0.042], shadow, 6);
      for (const off of [-1, 1])
        horn(
          foot,
          "Garra " + tag + ":" + off,
          [
            [off * 0.017, 0, 0],
            [off * 0.024, 0.029, 0.01],
            [off * 0.032, 0.042, 0.016],
          ],
          [0.013, 0.011, 0.002],
          thorn,
          5,
        );
      shaft(knee, "Banda " + tag, [0, 0.064, 0], [0, 0.125, 0], 0.067, 0.063, scout ? web : brass);
      shaft(knee, "Ponta " + tag, [0, 0.435, 0], [0, 0.482, 0], 0.038, 0.034, thorn);
      if (queen || (!scout && i === 0)) {
        horn(
          knee,
          "Espora " + tag,
          [
            [0, 0.15, 0],
            [s * 0.091, 0.102, 0],
            [s * 0.13, -0.027, 0],
          ],
          [0.055, 0.038, 0.001],
          thorn,
        );
        ell(hip, "Guarda " + tag, [0, L * 0.69, 0], [0.095, 0.133, 0.092], olive, 7);
      }
      if (morph) {
        const heavy = size === "colossal";
        if (heavy || size === "huge")
          ell(hip, "Fêmur segmentado", [0, L * 0.68, 0], [heavy ? 0.102 : 0.081, 0.126, 0.085], olive, 9);
        if (heavy || size === "gargantuan")
          horn(
            knee,
            "Ponta serrilhada",
            [
              [0, 0.031, 0.021],
              [0, 0.098, 0.084],
              [0, 0.185, 0.117],
            ],
            [0.051, 0.035, 0.001],
            heavy ? brass : moss,
          );
        for (let j = 0; j < (tiny ? 1 : 2); j++) {
          const y = Mlen * (0.36 + 0.115 * j);
          shaft(
            knee,
            "Anel",
            [0, y, 0],
            [0, y + 0.035, 0],
            0.054 - j * 0.005,
            0.051 - j * 0.005,
            j === 0 ? brass : thorn,
            8,
          );
        }
      }
      legs.push({ s, i, hx, hz, fx, fz, L, Mlen, hip, knee, foot });
    }
  // One vertex-coloured surface per moving segment, plus emissive eyes.
  const shell = M("Quitina", 0xffffff, { vertexColors: true });
  scene.traverse((node) => {
    if (!node.isGroup) return;
    const parts = node.children.filter((m) => m.isMesh && m.material !== eye && m.material !== glint);
    if (!parts.length) return;
    const pieces = parts.map((m) => {
      m.updateMatrix();
      const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry;
      g.applyMatrix4(m.matrix);
      g.deleteAttribute("uv");
      g.deleteAttribute("normal");
      const rgb = new Float32Array(g.attributes.position.count * 3);
      for (let i = 0; i < rgb.length; i += 3) m.material.color.toArray(rgb, i);
      g.setAttribute(
        "color",
        new T.BufferAttribute(
          Uint8Array.from(rgb, (x) => Math.round(x * 255)),
          3,
          true,
        ),
      );
      return g;
    });
    node.remove(...parts);
    mesh(node, node.name + "_Shell", mergeVertices(mergeGeometries(pieces)), shell);
  });
  const tracked = [
    core,
    belly,
    ...fangs.map((x) => x[1]),
    ...palps.map((x) => x[1]),
    ...legs.flatMap((l) => [l.hip, l.knee, l.foot]),
  ];
  function env(u, keys) {
    for (let i = 1; i < keys.length; i++)
      if (u <= keys[i][0]) {
        const a = keys[i - 1],
          b = keys[i],
          t = (u - a[0]) / (b[0] - a[0]);
        return T.MathUtils.lerp(a[1], b[1], t * t * (3 - 2 * t));
      }
    return keys.at(-1)[1];
  }
  const PI = Math.PI,
    UP = V(0, 1, 0);
  function pose(mode, u) {
    const p = 2 * PI * u,
      walk = mode === "Walk",
      atk = mode === "Attack",
      hit = mode === "Hit",
      death = mode === "Death",
      idle = mode === "Idle";
    const rear = atk
        ? env(u, [
            [0, 0],
            [0.16, 0.2],
            [0.3, 1],
            [0.46, 0],
            [1, 0],
          ])
        : 0,
      lunge = atk
        ? env(u, [
            [0, 0],
            [0.29, 0],
            [0.44, 1],
            [0.58, 0.64],
            [1, 0],
          ])
        : 0,
      spread = atk
        ? env(u, [
            [0, 0],
            [0.19, 0.25],
            [0.33, 1],
            [0.45, 0],
            [0.58, 0.15],
            [1, 0],
          ])
        : 0,
      snap = atk
        ? env(u, [
            [0, 0],
            [0.37, 0],
            [0.44, 1],
            [0.56, 0.45],
            [1, 0],
          ])
        : 0,
      recoil = hit ? Math.sin(PI * u) ** 2 : 0,
      curl = death ? T.MathUtils.smoothstep(u, 0.07, 0.86) : 0;
    core.position.set(
      0.014 * (walk ? Math.sin(p) : 0),
      0.48 +
        (idle ? 0.012 * Math.sin(p) : 0) +
        (walk ? 0.02 * Math.cos(p * 2) : 0) +
        (morph?.lift ?? (queen ? 0.205 : 0.115)) * rear -
        0.055 * lunge -
        0.085 * recoil -
        (tracker ? 0.189 : 0.22) * curl,
      -(queen ? 0.146 : 0.085) * rear +
        (morph?.advance ?? (queen ? 0.32 : 0.23)) * lunge -
        0.12 * recoil +
        (atk ? 0.016 * Math.max(0, 1 - Math.abs(u - 0.44) / 0.04) : 0),
    );
    core.rotation.set(
      -(queen ? 0.4 : 0.22) * rear + 0.085 * lunge - 0.18 * recoil - 0.01 * curl,
      walk ? 0.025 * Math.sin(p) : 0,
      walk ? 0.032 * Math.sin(p) : 0.07 * recoil + 0.03 * curl,
    );
    belly.rotation.set(
      0.055 * Math.sin(p) * (idle || walk) + 0.2 * rear - 0.17 * lunge - (tracker ? 0.37 : 0.14) * curl,
      walk ? 0.055 * Math.sin(p) : 0,
      0,
    );
    for (const [s, f] of fangs)
      f.rotation.set(
        -0.2 * spread + 0.24 * snap - 0.55 * curl + 0.03 * Math.sin(2 * p) * (idle || walk),
        s * (0.08 + 0.52 * spread - 0.26 * snap),
        0,
      );
    for (const [s, palp] of palps)
      palp.rotation.set(
        -0.38 * rear + 0.17 * lunge + 0.09 * Math.sin(p + s) * (idle || walk) + 0.18 * curl,
        s * (0.1 * rear - 0.17 * curl),
        0,
      );
    if (morph) belly.scale.y = morph.abdomen[1] * (1 - 0.21 * curl);
    core.updateMatrixWorld(true);
    const invCore = core.matrixWorld.clone().invert();
    for (const l of legs) {
      const phase = (u + ((l.i + (l.s > 0 ? 0 : 1)) % 2) * 0.5) % 1;
      const airborne = phase > 0.6;
      const stride = walk
        ? airborne
          ? T.MathUtils.lerp(-0.14, 0.14, (phase - 0.6) / 0.4)
          : T.MathUtils.lerp(0.14, -0.14, phase / 0.6)
        : 0;
      const rise = walk && airborne ? (morph?.step ?? 0.13) * Math.sin((PI * (phase - 0.6)) / 0.4) : 0;
      const front = l.i === 0;
      const rearish = l.i === 3;
      const footWorld = V(
        l.s * (l.fx * (1 - (morph ? 0.52 : tracker ? 0.31 : 0.6) * curl) - 0.1 * rear * (front ? 1 : 0)),
        0.038 + rise + (front ? (queen ? 0.49 : 0.3) * rear : 0),
        l.fz + stride + (front ? 0.2 * lunge - 0.08 * rear : rearish ? -0.03 * lunge : 0.06 * lunge),
      );
      if (death) {
        footWorld.z *= 1 - (morph ? 0.52 : tracker ? 0.31 : 0.6) * curl;
        footWorld.y = 0.038 + (tracker || morph ? 0 : 0.075) * T.MathUtils.smoothstep(curl, 0.96, 1);
      }
      const target = footWorld.applyMatrix4(invCore),
        start = l.hip.position.clone(),
        delta = target.clone().sub(start);
      const d = Math.min(l.L + l.Mlen - 1e-4, Math.max(0.03, delta.length())),
        unit = delta.normalize();
      const along = (l.L * l.L - l.Mlen * l.Mlen + d * d) / (2 * d),
        altitude = Math.sqrt(Math.max(0, l.L * l.L - along * along));
      const bend = V(l.s * 0.36, 1, 0)
        .addScaledVector(unit, -V(l.s * 0.36, 1, 0).dot(unit))
        .normalize();
      const joint = start.clone().addScaledVector(unit, along).addScaledVector(bend, altitude);
      const localUpper = joint.clone().sub(start).normalize();
      l.hip.quaternion.setFromUnitVectors(UP, localUpper);
      const lowerDir = target.clone().sub(joint).normalize();
      l.knee.position.set(0, l.L, 0);
      l.knee.quaternion.setFromUnitVectors(UP, lowerDir.applyQuaternion(l.hip.quaternion.clone().invert()));
      const total = l.hip.quaternion.clone().multiply(l.knee.quaternion);
      l.foot.quaternion.copy(total.invert()).multiply(core.quaternion.clone().invert());
    }
    if (morph) {
      core.updateMatrixWorld(true);
      core.position.y += 0.001 - new T.Box3().setFromObject(core, true).min.y;
    }
  }
  function bake(name, seconds) {
    const density = morph ? 2 : 1;
    const count = name === "Attack" ? 50 * density : Math.ceil(seconds * 36),
      times = [],
      bellyScales = [],
      values = tracked.map(() => ({ p: [], q: [] }));
    for (let i = 0; i <= count; i++) {
      pose(name, i / count);
      if (morph) bellyScales.push(...belly.scale.toArray());
      times.push(
        name === "Attack"
          ? i <= 22 * density
            ? ((i / (22 * density)) * cue) / 1000
            : cue / 1000 + ((seconds - cue / 1000) * (i - 22 * density)) / (28 * density)
          : (i * seconds) / count,
      );
      tracked.forEach((o, j) => {
        values[j].p.push(...o.position.toArray());
        values[j].q.push(...o.quaternion.toArray());
      });
    }
    return new T.AnimationClip(
      name,
      seconds,
      tracked
        .flatMap((o, j) => [
          new T.VectorKeyframeTrack(o.name + ".position", times, values[j].p),
          new T.QuaternionKeyframeTrack(o.name + ".quaternion", times, values[j].q),
        ])
        .concat(
          morph && name === "Death"
            ? [new T.VectorKeyframeTrack(belly.name + ".scale", times, bellyScales)]
            : [],
        ),
    );
  }
  const clips = (
    morph
      ? [
          ["Idle", morph.walk * 1.9],
          ["Walk", morph.walk],
          ["Attack", cue * 0.002],
          ["Hit", 0.52],
          ["Death", 1.3],
        ]
      : tracker
        ? [
            ["Idle", 2],
            ["Walk", 0.9],
            ["Attack", 0.86],
            ["Hit", 0.54],
            ["Death", 1.02],
          ]
        : scout
          ? [
              ["Idle", 1.6],
              ["Walk", 0.88],
              ["Attack", 1.05],
              ["Hit", 0.5],
              ["Death", 1.1],
            ]
          : [
              ["Idle", 2.0],
              ["Walk", 1.08],
              ["Attack", 1.24],
              ["Hit", 0.5],
              ["Death", 1.3],
            ]
  ).map(([n, d]) => bake(n, d));
  pose("Idle", 0);
  const binary = await new GLTFExporter().parseAsync(scene, { binary: true, animations: clips, trs: true });
  const model = await new GLTFLoader().parseAsync(binary, "");
  const mixer = new T.AnimationMixer(model.scene);
  const assert = (ok, m) => {
    if (!ok) throw Error(m);
  };
  function sample(name, t) {
    mixer.stopAllAction();
    const clip = model.animations.find((c) => c.name === name);
    const action = mixer.clipAction(clip).reset().setLoop(T.LoopOnce, 1);
    action.clampWhenFinished = true;
    action.play();
    mixer.setTime(t);
    model.scene.updateMatrixWorld(true);
    return {
      core: model.scene.getObjectByName("Pred_Core").position.clone(),
      legs: legs.map((l) => model.scene.getObjectByName(l.hip.name).quaternion.clone()),
      feet: legs.map((l) => model.scene.getObjectByName(l.foot.name).getWorldPosition(V())),
      fang: model.scene.getObjectByName("Fang_L").quaternion.clone(),
      box: new T.Box3().setFromObject(model.scene, true),
    };
  }
  const a = sample("Walk", 0),
    b = sample("Walk", 0.22),
    c = sample("Walk", 0.6),
    d = sample("Walk", clips[1].duration - 1e-5);
  assert(
    a.legs.every((q, i) => Math.max(q.angleTo(b.legs[i]), q.angleTo(c.legs[i])) > 0.12),
    "Every leg has to move",
  );
  assert(a.core.distanceTo(d.core) < 1e-3, "Walk drift");
  assert(
    a.feet.every((x, i) => x.distanceTo(d.feet[i]) < 1e-3),
    "Foot loop discontinuity",
  );
  const atk0 = sample("Attack", 0),
    windup = sample("Attack", cue * 0.00073),
    bite = sample("Attack", cue / 1000),
    end = sample("Attack", clips[2].duration - 1e-5);
  assert(windup.fang.angleTo(atk0.fang) > 0.3, "Fangs should open");
  assert(bite.fang.angleTo(windup.fang) > 0.48, "Fangs should close at cue");
  assert(bite.core.z - atk0.core.z > 0.18, "Forward bite lunge");
  assert(end.core.distanceTo(atk0.core) < 1e-3, "Attack drift");
  const idle = sample("Idle", 0),
    idleSize = idle.box.getSize(V());

  const ratio = targetHeight / idleSize.y;
  let maxSpan = 0;
  for (let k = 0; k < 36; k++) {
    model.scene.rotation.y = (k * Math.PI) / 18;
    sample("Idle", 0);
    const s = new T.Box3().setFromObject(model.scene, true).getSize(V());
    maxSpan = Math.max(maxSpan, s.x * ratio, s.z * ratio);
  }
  assert(maxSpan <= (morph?.cells ?? (large ? 2 : 1)), "Rest footprint too large: " + maxSpan);
  model.scene.rotation.y = 0;
  const verts = Uint8Array.from(new Uint8Array(binary));
  const meta = {
    id,
    label,
    monsterIds,
    bytes: verts.length,
    sha256: createHash("sha256").update(verts).digest("hex"),
    clips: model.animations.map((c) => [c.name, +c.duration.toFixed(3)]),
    cue,
    footprint: morph ? morph.footprint : large ? "Grande 2×2" : tracker ? "Pequeno 1×1" : "Médio 1×1",
    rawIdle: idleSize.toArray(),
    minY: idle.box.min.y,
    targetHeight,
    maxSpan,
    scale: targetHeight / (morph?.height ?? (large ? 1.5 : tracker ? 0.72 : 0.9)),
    walkLegMotion: a.legs.map((q, i) => Math.max(q.angleTo(b.legs[i]), q.angleTo(c.legs[i]))),
    biteLocalLunge: bite.core.z - atk0.core.z,
  };
  return { meta, verts };
}
