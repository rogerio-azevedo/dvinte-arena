import * as T from "three";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { joint, sculpt, type Point } from "../forja/sculpt";
import { animate } from "./motion";
import { mantle, coats, type Form } from "./variants";
import { skeleton } from "./skeleton";

const sides = [-1, 1] as const;
function wolf(form: Form) {
  const brush = sculpt();
  const { rock, rod, plate, box, lit, finish } = brush;
  const [slate, charcoal, shadow, silver, pearl, iris] =
    coats[form === "skeleton" ? "gray" : form];
  const white = 0xfff5df,
    ink = 0x151625;
  const oval = (
    n: T.Group,
    c: number,
    p: Point,
    r: Point,
    rot: Point = [0, 0, 0],
  ) => rock(n, c, p, r, rot, true);
  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Wolf_Core", [0, 0.473, 0]);
  const neck = joint(body, "Wolf_Neck", [0, 0.057, 0.248]);
  const head = joint(neck, "Wolf_Head", [0, 0.186, 0.223]);
  if (form === "alpha" || form === "skeleton") {
    // Keep the raised neck clear of the crest on a single square.
    body.scale.z = form === "alpha" ? 0.91 : 0.87;
    head.position.y += form === "alpha" ? 0.079 : 0.043;
  }
  const jaw = joint(head, "Wolf_Jaw", [0, -0.059, 0.087]);
  const ears: T.Group[] = [];
  joint(head, "Bite_Contact", [0, -0.065, 0.348]);
  if (form !== "skeleton") {
    mantle(form, brush, body, neck, head);
    // Rib cage tapers back to a high flank.
    oval(body, slate, [0, 0.028, -0.044], [0.187, 0.166, 0.465]);
    oval(body, shadow, [0, 0.034, -0.298], [0.187, 0.176, 0.221]);
    oval(body, silver, [0, -0.028, 0.128], [0.198, 0.185, 0.299]);
    oval(body, slate, [0, 0.026, 0.181], [0.223, 0.225, 0.278]);
    oval(
      body,
      charcoal,
      [0, 0.124, -0.043],
      [0.157, 0.104, 0.452],
      [-0.075, 0, 0],
    );
    oval(neck, shadow, [0, 0.076, 0.019], [0.239, 0.234, 0.273], [0.66, 0, 0]);
    oval(neck, pearl, [0, -0.02, 0.127], [0.182, 0.225, 0.173], [0.37, 0, 0]);
    rod(neck, pearl, [0, -0.073, 0.195], [0, -0.283, 0.135], 0.116, 0.003, 6);
    oval(head, slate, [0, 0.029, 0], [0.204, 0.184, 0.19]);
    oval(head, silver, [0, -0.017, 0.042], [0.205, 0.134, 0.176]);
    oval(head, shadow, [0, 0.086, 0.049], [0.151, 0.128, 0.134]);
    // Muzzle, black lips, articulated mandible and interleaved teeth.
    oval(head, ink, [0, -0.061, 0.193], [0.102, 0.049, 0.156]);
    oval(head, white, [0, -0.034, 0.195], [0.107, 0.067, 0.152]);
    oval(head, silver, [0, 0.012, 0.187], [0.089, 0.059, 0.148], [0.16, 0, 0]);
    box(head, ink, [0, 0.001, 0.326], [0.133, 0.089, 0.072], [0.22, 0, 0]);
    oval(head, 0x465162, [0, 0.036, 0.33], [0.046, 0.015, 0.026]);
    oval(jaw, pearl, [0, -0.048, 0.105], [0.088, 0.045, 0.133]);
    oval(jaw, ink, [0, -0.023, 0.112], [0.087, 0.028, 0.122]);
    oval(jaw, 0xb74859, [0, -0.003, 0.124], [0.059, 0.017, 0.096]);

    for (const s of sides) {
      for (let i = 0; i < 4; i++) {
        const y = 0.183 - i * 0.077;
        rod(
          neck,
          [charcoal, shadow, slate, silver][i],
          [s * 0.149, y, 0.06],
          [s * (0.19 + 0.017 * i), y - 0.055 - i * 0.03, -0.161 + i * 0.014],
          0.096,
          0.002,
          5,
        );
        rod(
          neck,
          i < 2 ? slate : pearl,
          [s * 0.117, y - 0.027, 0.163],
          [s * 0.204, y - 0.174, 0.063],
          0.088,
          0.003,
          6,
        );
      }
      for (let i = 0; i < 3; i++)
        rod(
          neck,
          i === 0 ? charcoal : shadow,
          [s * 0.073, 0.165 - i * 0.054, -0.042],
          [s * (0.106 + i * 0.033), 0.254 - 0.065 * i, -0.237],
          0.083,
          0.003,
          5,
        );
      oval(head, pearl, [s * 0.117, -0.035, 0.094], [0.095, 0.081, 0.094]);
      for (let i = 0; i < 3; i++)
        rod(
          head,
          [silver, pearl, white][i],
          [s * 0.146, 0.039 - i * 0.048, 0.074],
          [s * (0.269 - i * 0.018), 0.016 - i * 0.071, -0.049],
          0.075,
          0.002,
          5,
        );
      // Dark eye stripe with a bright iris and inset pupils.
      oval(
        head,
        ink,
        [s * 0.103, 0.046, 0.159],
        [0.076, 0.041, 0.03],
        [0.12, s * 0.54, s * 0.32],
      );
      oval(
        head,
        lit(iris),
        [s * 0.102, 0.045, 0.181],
        [0.041, 0.026, 0.018],
        [0, s * 0.56, s * 0.31],
      );
      oval(
        head,
        ink,
        [s * 0.098, 0.045, 0.198],
        [0.011, 0.021, 0.008],
        [0, s * 0.52, 0],
      );
      oval(
        head,
        lit(0xfff5cb),
        [s * 0.105, 0.057, 0.198],
        [0.007, 0.007, 0.006],
      );
      rod(
        head,
        shadow,
        [s * 0.037, 0.063, 0.196],
        [s * 0.181, 0.124, 0.102],
        0.029,
        0.032,
        6,
      );
      rod(
        head,
        silver,
        [s * 0.076, 0.098, 0.171],
        [s * 0.147, 0.127, 0.121],
        0.018,
        0.012,
        5,
      );
      rod(
        head,
        white,
        [s * 0.075, -0.061, 0.264],
        [s * 0.068, -0.137, 0.247],
        0.019,
        0.001,
        6,
      );
      rod(
        jaw,
        white,
        [s * 0.064, -0.037, 0.191],
        [s * 0.065, 0.02, 0.204],
        0.014,
        0.001,
        5,
      );
      const ear = joint(head, s === 1 ? "EarL" : "EarR", [
        s * 0.112,
        0.126,
        -0.047,
      ]);
      ears.push(ear);
      const triangle = (
        c: number,
        z: number,
        points: number[][],
        depth: number,
      ) =>
        plate(
          ear,
          c,
          [0, 0, z],
          points.map(([x, y]) => [s * x, y]),
          depth,
          [-0.19, s * 0.21, 0],
        );
      triangle(
        charcoal,
        -0.063,
        [
          [-0.094, 0.006],
          [-0.017, 0.123],
          [0.089, 0.237],
          [0.103, 0.049],
          [0.08, -0.035],
        ],
        0.084,
      );
      triangle(
        silver,
        0.021,
        [
          [-0.061, 0.018],
          [0.069, 0.192],
          [0.079, 0.035],
          [0.053, -0.006],
        ],
        0.008,
      );
      triangle(
        0x724856,
        0.034,
        [
          [-0.029, 0.025],
          [0.057, 0.15],
          [0.058, 0.034],
        ],
        0.006,
      );
    }
  }
  const tail: T.Group[] = [];
  let parent = body;
  for (let i = 0; i < 4; i++) {
    const n = joint(
      parent,
      ["Wolf_Tail", "Wolf_TailTip", "Brush", "BrushTip"][i],
      i ? [0, 0, -0.167] : [0, 0.078, -0.397],
    );
    if (form !== "skeleton") {
      const c = [shadow, slate, slate, charcoal][i];
      const width = [0.087, 0.115, 0.117, 0.087][i];
      rod(
        n,
        c,
        [0, 0, 0],
        [0, 0, i === 3 ? -0.195 : -0.187],
        width,
        [0.122, 0.124, 0.091, 0.002][i],
        8,
      );
      if (i < 3) {
        oval(n, c, [0, 0, -0.115], [width, width, 0.118]);
        for (const s of sides)
          rod(
            n,
            i === 2 ? shadow : silver,
            [s * 0.048, -0.045, -0.059],
            [s * 0.09, -0.093, -0.226],
            0.06,
            0.002,
            5,
          );
        rod(n, shadow, [0, 0.05, -0.044], [0, 0.109, -0.24], 0.07, 0.003, 5);
      }
    }
    tail.push(n);
    parent = n;
  }
  const legs = [];
  for (const s of sides)
    for (const rear of [false, true]) {
      const id = "Wolf_" + (rear ? "Back" : "Front") + (s > 0 ? "L" : "R");
      const hip = joint(root, id + "Hip"),
        knee = joint(root, id + "Knee"),
        ankle = joint(root, id + "Ankle"),
        paw = joint(root, id + "Paw");
      if (form !== "skeleton") {
        const broad = form === "dire" || form === "lord" || form === "alpha";
        if (broad) {
          oval(hip, slate, [0, 0.195, 0], [0.143, 0.794, 0.162]);
          oval(paw, pearl, [0, 0.065, 0.059], [0.107, 0.066, 0.111]);
        }
        oval(
          hip,
          rear ? shadow : slate,
          [0, 0.22, 0],
          [0.115, 0.76, rear ? 0.148 : 0.126],
        );
        rod(hip, slate, [0, 0.32, 0], [0, 1, 0], 0.104, 0.065, 7);
        oval(knee, silver, [0, 0.055, 0], [0.071, 0.38, 0.072]);
        rod(knee, silver, [0, 0, 0], [0, 1, 0], 0.069, 0.049, 7);
        rod(ankle, pearl, [0, -0.08, 0], [0, 1, 0], 0.054, 0.048, 7);
        oval(ankle, pearl, [0, 0.02, 0], [0.055, 0.21, 0.054]);
        oval(paw, pearl, [0, 0.054, 0.026], [0.088, 0.055, 0.099]);
        for (let j = -1; j <= 1; j++) {
          const z = 0.091 - 0.014 * Math.abs(j);
          oval(paw, white, [j * 0.048, 0.037, z], [0.039, 0.037, 0.058]);
          rod(
            paw,
            ink,
            [j * 0.048, 0.036, z + 0.04],
            [j * 0.049, 0.012, z + 0.078],
            0.014,
            0.001,
            5,
          );
        }
      }
      legs.push({ s, rear, hip, knee, ankle, paw });
    }
  const rig = { form, root, body, head, neck, jaw, legs, ears, tail };
  if (form === "skeleton") skeleton(rig, brush);
  finish();
  root.traverse((n) => {
    if (!(n instanceof T.Mesh)) return;
    // glTF computes flat face normals when NORMAL is absent. Share vertices along facets.
    n.geometry.deleteAttribute("normal");
    const geo = mergeVertices(n.geometry, 1e-5);
    geo.setAttribute(
      "color",
      new T.Uint8BufferAttribute(
        Uint8Array.from(geo.getAttribute("color").array, (v: number) =>
          Math.round(v * 255),
        ),
        3,
        true,
      ),
    );
    n.geometry = geo;
  });
  return rig;
}
export { wolf as buildWolfRig };
export type WolfRig = ReturnType<typeof wolf>;
export function buildWolf(form: Form, cueMs: number) {
  const rig = wolf(form);
  const clips = animate(rig);
  // Preserve the key poses and retime the bite to the individual sheet.
  const bite = clips.find((c) => c.name === "Attack")!;
  const rate = cueMs / 380;
  for (const track of bite.tracks) track.scale(rate);
  bite.resetDuration();
  return { root: rig.root, clips };
}
