import { crawler, stinger } from "../artropodes/insects";
import * as T from "three";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { BESTIARIO_LOTE16_TOKENS } from "../../../lib/minis/bestiario-lote16";
import { exportGlb } from "../../../scripts/tokens/export";
import { sculpt, joint } from "../forja/sculpt";
import { optimizeBipedGeometry } from "../lote11/biped";

const SIDES = [-1, 1] as const;
const { sin, cos, PI } = Math;
const smooth = (v: number) => T.MathUtils.smoothstep(v, 0, 1);

function bakeClips(root: T.Group, pose: (name: string, t: number) => void, lengths: Record<string, number>) {
  pose("Idle", 0);
  const clips: T.AnimationClip[] = [];
  for (const [name, duration] of Object.entries(lengths)) {
    const times: number[] = [];
    const tracks: T.KeyframeTrack[] = [];
    const nodes: T.Group[] = [];
    root.traverse((n) => {
      if (n instanceof T.Group && n !== root) nodes.push(n);
    });
    const frames = Math.max(16, Math.ceil(duration * 16));
    const data = new Map<string, number[]>();
    for (let i = 0; i <= frames; i++) {
      times.push((duration * i) / frames);
      pose(name, i / frames);
      for (const n of nodes) {
        for (const k of ["position", "quaternion", "scale"] as const) {
          const key = `${n.name}.${k}`;
          if (!data.has(key)) data.set(key, []);
          data.get(key)!.push(...n[k].toArray());
        }
      }
    }
    pose("Idle", 0);
    for (const [key, values] of data) {
      const q = key.endsWith(".quaternion");
      const width = q ? 4 : 3;
      if (values.every((x, i) => Math.abs(x - values[i % width]) < 1e-5)) {
        const [node, prop] = key.split(".");
        const base = root.getObjectByName(node)![prop as "scale" | "quaternion" | "position"].toArray();
        if (base.every((v, i) => Math.abs(v - values[i]) < 1e-5)) continue;
        tracks.push(q ? new T.QuaternionKeyframeTrack(key, [0], values.slice(0, 4)) : new T.VectorKeyframeTrack(key, [0], values.slice(0, 3)));
      } else {
        tracks.push(q ? new T.QuaternionKeyframeTrack(key, times, values) : new T.VectorKeyframeTrack(key, times, values));
      }
    }
    clips.push(new T.AnimationClip(name, duration, tracks).optimize());
  }
  return clips;
}

function buildMantis(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const sc = 1.2;
  const leaf = 0x4ca43e;
  const dark = 0x2c6c28;
  const lime = 0x86cc48;
  const eyeCol = lit(0xffe444);

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.44 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);
  // Rear leaf-like abdomen + folded wings
  rock(body, leaf, [0, 0.06 * sc, -0.22 * sc], [0.22 * sc, 0.18 * sc, 0.42 * sc], [0.2, 0, 0], true);
  rock(body, lime, [0, 0.16 * sc, -0.24 * sc], [0.24 * sc, 0.08 * sc, 0.44 * sc], [0.2, 0, 0], true);

  // Towering upright prothorax + triangular head + twin raptorial scythe forelegs!
  const torso = joint(body, "Torso", [0, 0.12 * sc, 0.14 * sc]);
  rod(torso, leaf, [0, 0, 0], [0, 0.62 * sc, 0.22 * sc], 0.095 * sc, 0.072 * sc, 6);
  const head = joint(torso, "Head", [0, 0.64 * sc, 0.24 * sc]);
  rock(head, lime, [0, 0.04 * sc, 0.02 * sc], [0.16 * sc, 0.095 * sc, 0.1 * sc], [0, 0, 0], true);
  for (const s of SIDES) {
    rock(head, eyeCol, [s * 0.14 * sc, 0.08 * sc, 0.06 * sc], [0.048 * sc, 0.048 * sc, 0.042 * sc], [0, 0, 0], true);
    rod(head, dark, [s * 0.05 * sc, 0.1 * sc, 0.06 * sc], [s * 0.18 * sc, 0.28 * sc, 0.22 * sc], 0.012 * sc, 0.004 * sc, 4);
  }

  head.scale.setScalar(1.42);
  for(const s of SIDES){
    rock(head,leaf,[s*.069,.017,.093],[.094,.082,.051],[0,0,s*.47]);
    rock(head,0x192a20,[s*.151,.079,.099],[.022,.031,.017]);
    rod(head,0xf9e08c,[s*.031,-.011,.126],[s*.016,-.061,.159],.018,.001);
    rod(head,dark,[s*.021,.079,.121],[s*.126,.152,.077],.014,.022);
    rock(body,dark,[s*.123,.193,-.257],[.171,.091,.52],[.21,0,s*.19],true);
    rod(body,lime,[s*.058,.239,.047],[s*.171,.347,-.648],.021,.007);
    rock(torso,leaf,[s*.102,.538,.205],[.113,.192,.126],[.39,0,s*.32]);
    for(let i=0;i<5;i++)rock(torso,i%2?dark:lime,[s*.041,.114+i*.093,.124+i*.039],[.078,.054,.054]);
  }
  const scythes: { side: -1 | 1; upper: T.Group; blade: T.Group }[] = [];
  for (const s of SIDES) {
    const upper = joint(torso, `ScytheUp${s > 0 ? "L" : "R"}`, [s * 0.12 * sc, 0.5 * sc, 0.22 * sc]);
    rod(upper, leaf, [0, 0, 0], [s * 0.08 * sc, -0.24 * sc, 0.24 * sc], 0.044 * sc, 0.038 * sc, 5);
    const blade = joint(upper, `ScytheBlade${s > 0 ? "L" : "R"}`, [s * 0.08 * sc, -0.24 * sc, 0.24 * sc]);
    rod(blade, dark, [0, 0, 0], [-s * 0.02 * sc, -0.24 * sc, 0.34 * sc], 0.042 * sc, 0.012 * sc, 5);
    rock(upper,leaf,[s*.051,-.123,.149],[.084,.112,.211],[.78,0,0],true);
    rock(blade,lime,[0,0,0],[.084,.084,.084]);
    rod(blade,0xffdf83,[0,0,0],[-s*.03,-.302,.43],.064,.014,6);
    rod(blade,0xffdf83,[-s*.03,-.302,.43],[-s*.09,-.406,.464],.023,.001,6);
    for(let j=0;j<5;j++){
      rod(blade,dark,[0,-.051-j*.048,.08+j*.067],[-s*.057,-.149-j*.048,.054+j*.067],.021,.002,5);
    }
    scythes.push({ side: s, upper, blade });
  }

  // 4 slender walking legs
  const legs: { idx: number; side: -1 | 1; baseYaw: number; hip: T.Group }[] = [];
  for (const side of SIDES) {
    for (let idx = 0; idx < 2; idx++) {
      const zOff = (0.04 - idx * 0.26) * sc;
      const baseYaw = side * (idx === 0 ? 0.3 : -0.4);
      const hip = joint(body, `Leg${side > 0 ? "L" : "R"}${idx}`, [side * 0.16 * sc, -0.02 * sc, zOff]);
      hip.rotation.y = baseYaw;
      rod(hip, dark, [0, 0, 0], [side * 0.32 * sc, 0.14 * sc, 0], 0.03 * sc, 0.022 * sc, 5);
      rod(hip, leaf, [side * 0.32 * sc, 0.14 * sc, 0], [side * 0.42 * sc, -0.44 * sc, 0], 0.022 * sc, 0.01 * sc, 5);
      rock(hip,lime,[side*.381,.168,0],[.069,.082,.069]);
      rod(hip,dark,[side*.382,.162,0],[side*.478,-.315,0],.049,.022,6);
      legs.push({ idx, side, baseYaw, hip });
    }
  }

  finish();
  optimizeBipedGeometry(root);

  function pose(name: string, t: number) {
    const idle = name === "Idle";
    const walk = name === "Walk";
    const attack = name === "Attack";
    const hit = name === "Hit";
    const death = name === "Death";
    const u = idle || walk ? t * 2 * PI : 0;
    const bell = (a: number, b: number, c: number) => smooth((t - a) / (b - a)) * smooth((c - t) / (c - b));
    const load = attack ? bell(0, 0.24, 0.45) : 0;
    const strike = attack ? bell(0.24, 0.5, 0.84) : 0;
    const flinch = hit ? bell(0, 0.28, 1.0) : 0;
    const fall = death ? smooth((t - 0.12) / 0.76) : 0;

    body.position.set(0, bodyY + (idle ? 0.02 * sin(u) * sc : 0) - 0.04 * flinch * sc - fall * 0.26 * sc, (0.38 * strike - 0.12 * load - 0.1 * flinch) * sc);
    body.rotation.set(-0.16 * load + 0.22 * strike - 0.14 * flinch + 0.14 * fall, 0, flinch * 0.14 + 0.14 * fall);
    body.scale.set(1 + fall * 0.12, 1 - fall * 0.54, 1);
    torso.rotation.set(-0.22 * load + 0.36 * strike + 0.05 * sin(u) * (1 - fall) + 1.15 * fall, 0.1 * sin(u) * (1 - fall), 0);
    head.rotation.set(0.1 * sin(u) * (1 - fall), 0.22 * sin(u) * (1 - fall), 0);
    for (const scy of scythes) {
      scy.upper.rotation.set(-0.96 * load - 1.03 * strike - 0.2 * fall, 0, scy.side * (0.18 * load + 0.32 * fall));
      scy.blade.rotation.set(1.12 + .3 * load - 1.28 * strike, 0, 0);
    }
    for (const l of legs) {
      const ph = u * (walk ? 2 : 1) + l.idx * 1.6 + (l.side > 0 ? PI : 0);
      l.hip.rotation.set(0, l.baseYaw + (walk ? 0.26 : 0.04) * cos(ph) * (1 - fall), l.side * ((walk ? Math.max(0, sin(ph)) * 0.22 : 0.04 * sin(ph)) * (1 - fall) - 0.4 * fall));
    }
    root.updateMatrixWorld(true);
    const box = new T.Box3().setFromObject(root, true);
    if (Number.isFinite(box.min.y)) for (const c of root.children) c.position.y -= box.min.y;
  }

  return { root, clips: bakeClips(root, pose, { Idle: 2.6, Walk: 1.06, Attack: impactCueMs * 0.002, Hit: 0.52, Death: 1.4 }) };
}

function buildSwarm(kind: "centipede" | "locust", impactCueMs: number) {
  const { rock, rod, plate, lit, finish } = sculpt();
  const isLocust = kind === "locust";
  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0, 0]);
  const units: { grp: T.Group; bx: number; by: number; bz: number; ph: number; face?: T.Group; wings?: T.Group[] }[] = [];

  const count = isLocust ? 8 : 7;
  for (let i = 0; i < count; i++) {
    const ang = (i / count) * 2 * PI + (i % 2) * 0.25;
    const rad = i === 0 ? 0.04 : 0.24 + (i % 2) * 0.1;
    const bx = Math.cos(ang) * rad;
    const bz = Math.sin(ang) * rad;
    const by = isLocust ? 0.22 + (i % 3) * 0.14 : 0.08 + (i % 2) * 0.04;
    const grp = joint(body, `SwarmUnit${i}`, [bx, by, bz]);
    if (isLocust) {
      rock(grp, 0x6c8832, [0, 0, 0], [0.055, 0.048, 0.13], [0, 0, 0], false);
      rock(grp, 0xc8a436, [0, 0.02, 0.09], [0.045, 0.042, 0.05], [0, 0, 0], false);
      rock(grp, lit(0xffe044), [0, 0.03, 0.13], [0.03, 0.02, 0.016], [0, 0, 0], false);
      const wList: T.Group[] = [];
      for (const s of SIDES) {
        const w = joint(grp, `W${i}${s > 0 ? "L" : "R"}`, [s * 0.04, 0.04, 0.02]);
        plate(w, 0xd8dca6, [0, 0, 0], [[0, 0], [s * 0.14, 0.04], [s * 0.1, -0.05], [0, -0.04]], 0.008, [0.1, 0, 0]);
        wList.push(w);
      }
      units.push({ grp, bx, by, bz, ph: i * 0.9, wings: wList });
    } else {
      // A raised lookout and six smaller bodies sharing the ground plane.
      const carapace = i%2 ? 0xd64621 : 0xe48223;
      const high = i===0 ? .295 : .069 + .025*(i%3);
      const face = joint(grp, "Scout"+i, [0,high,.113]);
      rock(face,0x611827,[0,.021,.024],[.07,.064,.074],[0,0,0],true);
      for(const d of SIDES){
        rock(face,lit(0xffcb30),[d*.031,.036,.083],[.016,.013,.012]);
        rod(face,carapace,[d*.035,.043,.054],[d*.08,.126,.115],.011,.002,4);
        rod(face,0xffb641,[d*.045,.004,.069],[d*.023,-.031,.124],.018,.002,4);
      }
      for(let k=0;k<7;k++){
        const f=1-k/6, y=.027+(high-.027)*f*f, z=.089-k*.043;
        rock(grp,k%2?carapace:0x762133,[0,y,z],[.064,i===0?.077:.049,.059],[0,0,0],true);
        for(const d of SIDES){
          rod(grp,0x632130,[d*.037,y,z],[d*.099,y-.042,z-.029],.015,.005,4);
        }
      }
      units.push({ grp, bx, by, bz, ph: i * 1.1, face });
    }
  }

  finish();
  optimizeBipedGeometry(root);

  function pose(name: string, t: number) {
    const idle = name === "Idle";
    const walk = name === "Walk";
    const attack = name === "Attack";
    const hit = name === "Hit";
    const death = name === "Death";
    const u = idle || walk ? t * 2 * PI : 0;
    const bell = (a: number, b: number, c: number) => smooth((t - a) / (b - a)) * smooth((c - t) / (c - b));
    const load = attack ? bell(0, 0.24, 0.45) : 0;
    const strike = attack ? bell(0.24, 0.5, 0.84) : 0;
    const flinch = hit ? bell(0, 0.28, 1.0) : 0;
    const fall = death ? smooth((t - 0.12) / 0.76) : 0;
    const flight = isLocust && walk ? smooth(t * 5) * smooth((1 - t) * 5) : 0;

    body.position.set(0, flight * 0.32, 0.34 * strike - 0.1 * load - 0.08 * flinch);
    body.scale.set(1 + fall * 0.14, 1 - fall * 0.62, 1 + fall * 0.1);
    for (const un of units) {
      const orb = (walk ? 0.1 : 0.05) * (1 - fall);
      un.grp.position.set(
        un.bx + cos(u + un.ph) * orb,
        un.by * (1 - fall * 0.78) + sin(u * 2 + un.ph) * (isLocust ? 0.05 : 0.02) * (1 - fall),
        un.bz + sin(u + un.ph) * orb + strike * 0.12,
      );
      un.grp.rotation.set(0.14 * strike + 0.15 * fall, sin(u + un.ph) * 0.35 * (1 - fall), flinch * 0.2 + 0.3 * fall);
      if (un.face) {
        const pace=walk?.042:.012;
        un.grp.position.set(.78*un.bx+pace*cos(u+un.ph),.015, .81*un.bz+pace*sin(u+un.ph)+strike*.119);
        un.grp.rotation.y=.35*sin(u+un.ph)+.28*sin(un.ph);
        un.face.rotation.x=.22*sin(u+un.ph)+.32*strike;
      }
      if (un.wings) {
        for (let wi = 0; wi < un.wings.length; wi++) {
          const s = wi === 0 ? -1 : 1;
          un.wings[wi].rotation.set(0, s * 0.2, s * (0.3 * sin(u * 4 + un.ph) * (1 - fall) - 0.3 * fall));
        }
      }
    }
    root.updateMatrixWorld(true);
    const box = new T.Box3().setFromObject(root, true);
    if (Number.isFinite(box.min.y)) for (const c of root.children) c.position.y -= box.min.y;
  }

  return { root, clips: bakeClips(root, pose, { Idle: 2.6, Walk: isLocust ? 1.48 : 1.08, Attack: impactCueMs * 0.002, Hit: 0.52, Death: 1.4 }) };
}

async function main() {
  const outDir = resolve(process.cwd(), "public/minis/tokens/monsters");
  const manifest: {
    id: string;
    size: string;
    targetHeight: number;
    url: string;
    bytes: number;
    sha256: string;
    clips: { name: string; duration: number }[];
  }[] = [];

  for (const token of BESTIARIO_LOTE16_TOKENS) {
    const cue = token.impactCueMs ?? 460;
    const built =
      token.id === "giant-ant-worker"
        ? crawler("worker", cue)
        : token.id === "giant-ant-queen"
          ? crawler("queen", cue)
          : token.id === "giant-ant-soldier"
            ? crawler("soldier", cue)
            : token.id === "centipede-swarm"
              ? buildSwarm("centipede", cue)
              : token.id === "giant-bee"
                ? stinger("bee", cue)
                : token.id === "giant-wasp"
                  ? stinger("wasp", cue)
                  : token.id === "giant-bombardier-beetle"
                    ? crawler("bombardier", cue)
                    : token.id === "giant-stag-beetle"
                      ? crawler("stag", cue)
                      : token.id === "giant-praying-mantis"
                        ? buildMantis(cue)
                        : buildSwarm("locust", cue);

    const outPath = resolve(outDir, `${token.id}.glb`);
    await exportGlb(built.root, built.clips, outPath);

    const bytes = readFileSync(outPath);
    const sha256 = createHash("sha256").update(bytes).digest("hex");
    manifest.push({
      id: token.id,
      size: token.size,
      targetHeight: token.targetHeight,
      url: token.url,
      bytes: bytes.length,
      sha256,
      clips: built.clips.map((c) => ({ name: c.name, duration: Number(c.duration.toFixed(3)) })),
    });
    console.log(
      `Built ${token.id} (${token.size}) -> ${(bytes.length / 1024).toFixed(1)} KB [${built.clips.map((c) => `${c.name}:${c.duration.toFixed(2)}s`).join(", ")}]`,
    );
  }

  writeFileSync(resolve(process.cwd(), "assets/monsters/lote16/manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
