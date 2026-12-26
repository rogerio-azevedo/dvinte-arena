import * as T from "three";
import { sculpt, joint } from "../forja/sculpt";
import { optimizeBipedGeometry, type BipedWeapon, type BipedOffhand } from "../lote11/biped";

const SIDES = [-1, 1] as const;
const { sin, PI } = Math;
const smooth = (v: number) => T.MathUtils.smoothstep(v, 0, 1);

export function bakeUndeadClips(root: T.Group, pose: (name: string, t: number) => void, lengths: Record<string, number>, sampleContact = false) {
  pose("Idle", 0);
  const clips: T.AnimationClip[] = [];
  for (const [name, duration] of Object.entries(lengths)) {
    const times: number[] = [];
    const tracks: T.KeyframeTrack[] = [];
    const nodes: T.Group[] = [];
    root.traverse((n) => {
      if (n instanceof T.Group && n !== root) nodes.push(n);
    });
    const steps = Math.max(16, Math.ceil(duration * 16));
    // The bite must have a key at the exact midpoint, even for odd frame counts.
    const frames = sampleContact && name === "Attack" ? steps + steps % 2 : steps;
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

export interface BipedUndeadConfig {
  id: string;
  scale: number;
  kind: "skeleton" | "zombie" | "devourer";
  skullStyle: "human" | "ettin" | "owlbear" | "troll" | "minotaur" | "lizard" | "goblin" | "ogre";
  weaponRight: BipedWeapon;
  offhandLeft: BipedOffhand;
  bodyCol: number;
  ragCol: number;
  trimCol: number;
  eyeCol: number;
  soulCol?: number;
  hasTail?: boolean;
}

export function buildBipedUndead(cfg: BipedUndeadConfig, impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const sc = cfg.scale;
  const bone = 0xe4dcc6;
  const darkBone = 0xb4aa94;
  const eyeMat = lit(cfg.eyeCol);
  const isSkel = cfg.kind === "skeleton";
  const isDev = cfg.kind === "devourer";

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.52 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);

  // Pelvis
  rock(body, isSkel ? bone : cfg.ragCol, [0, 0, 0], [0.18 * sc, 0.09 * sc, 0.13 * sc], [0, 0, 0], true);

  // Spine / Torso
  const torso = joint(body, "Torso", [0, 0.06 * sc, 0]);
  const torsoH = 0.46 * sc;
  const hunch = cfg.kind === "zombie" || cfg.skullStyle === "troll" ? 0.09 * sc : 0.04 * sc;

  if (isSkel || isDev) {
    // Exposed spine + sculpted ribcage!
    rod(torso, isDev ? cfg.bodyCol : bone, [0, 0, -0.02 * sc], [0, torsoH, hunch - 0.02 * sc], 0.055 * sc, 0.05 * sc, 6);
    for (let r = 0; r < 4; r++) {
      const ry = (0.14 + r * 0.08) * sc;
      const rw = (0.18 + (r === 2 ? 0.03 : 0)) * sc;
      for (const s of SIDES) {
        rod(torso, bone, [0, ry, -0.02 * sc], [s * rw, ry + 0.01 * sc, 0.08 * sc], 0.02 * sc, 0.016 * sc, 4);
        rod(torso, bone, [s * rw, ry + 0.01 * sc, 0.08 * sc], [s * (isDev ? 0.08 : 0.03) * sc, ry - 0.01 * sc, 0.16 * sc], 0.016 * sc, 0.012 * sc, 4);
      }
    }
    // Clavicle shoulder bar
    rod(torso, bone, [-0.24 * sc, torsoH * 0.88, hunch], [0.24 * sc, torsoH * 0.88, hunch], 0.03 * sc, 0.03 * sc, 5);
    if (isDev && cfg.soulCol !== undefined) {
      // Glowing trapped emerald soul inside the Devourer's open chest cage!
      const soulMat = lit(cfg.soulCol);
      rock(torso, soulMat, [0, torsoH * 0.56, 0.06 * sc], [0.095 * sc, 0.12 * sc, 0.085 * sc], [0, 0, 0], true);
      rock(torso, 0x162418, [0, torsoH * 0.58, 0.14 * sc], [0.03 * sc, 0.024 * sc, 0.018 * sc], [0, 0, 0], true);
    }
    // Tattered shroud cape for giant/skeletal figures
    rock(torso, cfg.ragCol, [0, torsoH * 0.35, -0.14 * sc], [0.21 * sc, 0.36 * sc, 0.032 * sc], [0.2, 0, 0], true);
  } else {
    // Zombie decaying torso + visible exposed rib patch
    rod(torso, cfg.ragCol, [0, 0, 0], [0, torsoH, hunch], 0.19 * sc, 0.23 * sc, 7);
    rock(torso, cfg.bodyCol, [0, torsoH * 0.56, hunch + 0.04 * sc], [0.21 * sc, 0.18 * sc, 0.14 * sc], [0, 0, 0], true);
    for (let r = 0; r < 3; r++) {
      rod(torso, bone, [-0.02 * sc, (0.2 + r * 0.06) * sc, hunch + 0.15 * sc], [0.11 * sc, (0.2 + r * 0.06) * sc, hunch + 0.13 * sc], 0.014 * sc, 0.012 * sc, 4);
    }
    for (const s of SIDES) {
      rock(torso, cfg.trimCol, [s * 0.24 * sc, torsoH * 0.84, hunch], [0.095 * sc, 0.08 * sc, 0.095 * sc], [0, 0, -s * 0.2], true);
    }
  }

  function makeSkull(parent: T.Group, k: BipedUndeadConfig["skullStyle"], headScale: number) {
    const col = isSkel ? bone : cfg.bodyCol;
    rock(parent, col, [0, 0.11 * headScale, 0.02 * headScale], [0.125 * headScale, 0.13 * headScale, 0.13 * headScale], [0, 0, 0], true);
    if (k === "owlbear") {
      rod(parent, darkBone, [0, 0.08 * headScale, 0.12 * headScale], [0, 0.04 * headScale, 0.26 * headScale], 0.06 * headScale, 0.014 * headScale, 5);
    } else if (k === "minotaur") {
      rod(parent, col, [0, 0.06 * headScale, 0.11 * headScale], [0, 0.04 * headScale, 0.24 * headScale], 0.075 * headScale, 0.052 * headScale, 6);
      for (const s of SIDES) {
        rod(parent, bone, [s * 0.1 * headScale, 0.18 * headScale, 0.02 * headScale], [s * 0.26 * headScale, 0.28 * headScale, 0.14 * headScale], 0.036 * headScale, 0.008 * headScale, 5);
      }
    } else if (k === "lizard") {
      rod(parent, col, [0, 0.07 * headScale, 0.11 * headScale], [0, 0.05 * headScale, 0.24 * headScale], 0.072 * headScale, 0.042 * headScale, 6);
    } else if (k === "goblin" || k === "troll") {
      for (const s of SIDES) {
        rod(parent, col, [s * 0.11 * headScale, 0.12 * headScale, 0], [s * 0.22 * headScale, 0.16 * headScale, -0.04 * headScale], 0.026 * headScale, 0.006 * headScale, 4);
      }
    }
    if (isSkel || isDev) {
      rock(parent, darkBone, [0, 0.02 * headScale, 0.08 * headScale], [0.075 * headScale, 0.042 * headScale, 0.07 * headScale], [0, 0, 0], true);
    }
    for (const s of SIDES) {
      rock(parent, eyeMat, [s * 0.052 * headScale, 0.115 * headScale, 0.132 * headScale], [0.024 * headScale, 0.02 * headScale, 0.016 * headScale], [0, 0, 0], true);
    }
  }

  let head: T.Group;
  let head2: T.Group | undefined;
  if (cfg.skullStyle === "ettin") {
    head = joint(torso, "HeadL", [0.12 * sc, torsoH + 0.05 * sc, hunch + 0.02 * sc]);
    head2 = joint(torso, "HeadR", [-0.12 * sc, torsoH + 0.05 * sc, hunch + 0.02 * sc]);
    makeSkull(head, "human", sc * 0.92);
    makeSkull(head2, "human", sc * 0.92);
  } else {
    head = joint(torso, "Head", [0, torsoH + 0.05 * sc, hunch + 0.02 * sc]);
    makeSkull(head, cfg.skullStyle, sc);
  }

  const limbCol = isSkel ? bone : cfg.bodyCol;
  const armR = (isSkel ? 0.036 : isDev ? 0.044 : 0.064) * sc;
  const armUpL = joint(torso, "ArmUpL", [0.25 * sc, torsoH * 0.86, hunch]);
  rod(armUpL, limbCol, [0, 0, 0], [0.04 * sc, -0.23 * sc, 0.05 * sc], armR, armR * 0.85, 5);
  const armLowL = joint(armUpL, "ArmLowL", [0.04 * sc, -0.23 * sc, 0.05 * sc]);
  rod(armLowL, limbCol, [0, 0, 0], [0, -0.22 * sc, 0.16 * sc], armR * 0.85, armR * 0.7, 5);

  const armUpR = joint(torso, "ArmUpR", [-0.25 * sc, torsoH * 0.86, hunch]);
  rod(armUpR, limbCol, [0, 0, 0], [-0.04 * sc, -0.23 * sc, 0.05 * sc], armR, armR * 0.85, 5);
  const armLowR = joint(armUpR, "ArmLowR", [-0.04 * sc, -0.23 * sc, 0.05 * sc]);
  rod(armLowR, limbCol, [0, 0, 0], [0, -0.22 * sc, 0.16 * sc], armR * 0.85, armR * 0.7, 5);

  if (cfg.offhandLeft === "claw") {
    for (const dx of [-0.025, 0, 0.025]) {
      rod(armLowL, bone, [dx * sc, -0.22 * sc, 0.16 * sc], [dx * sc, -0.27 * sc, 0.3 * sc], 0.013 * sc, 0.004 * sc, 4);
    }
  } else if (cfg.offhandLeft === "dagger") {
    rod(armLowL, 0x9aa4ae, [0, -0.22 * sc, 0.16 * sc], [0, -0.14 * sc, 0.44 * sc], 0.02 * sc, 0.005 * sc, 4);
  }

  if (cfg.weaponRight === "morningstar" || cfg.weaponRight === "club") {
    rod(armLowR, 0x5c3e26, [0, -0.24 * sc, 0.12 * sc], [0, 0.2 * sc, 0.72 * sc], 0.026 * sc, 0.054 * sc, 6);
    if (cfg.weaponRight === "morningstar") {
      rock(armLowR, 0x8e96a0, [0, 0.2 * sc, 0.72 * sc], [0.088 * sc, 0.088 * sc, 0.088 * sc], [0, 0, 0], true);
    }
  } else if (cfg.weaponRight === "greataxe") {
    rod(armLowR, 0x5c3e26, [0, -0.24 * sc, 0.08 * sc], [0, 0.26 * sc, 0.92 * sc], 0.028 * sc, 0.024 * sc, 6);
    rock(armLowR, 0x9aa2ac, [0, 0.22 * sc, 0.82 * sc], [0.03 * sc, 0.2 * sc, 0.16 * sc], [0.25, 0, 0], true);
  } else {
    for (const dx of [-0.025, 0, 0.025]) {
      rod(armLowR, bone, [dx * sc, -0.22 * sc, 0.16 * sc], [dx * sc, -0.27 * sc, 0.32 * sc], 0.014 * sc, 0.004 * sc, 4);
    }
  }

  const legR = (isSkel ? 0.042 : 0.072) * sc;
  const thighL = joint(body, "ThighL", [0.11 * sc, -0.04 * sc, 0]);
  rod(thighL, limbCol, [0, 0, 0], [0, -0.25 * sc, 0.02 * sc], legR, legR * 0.82, 5);
  const shinL = joint(thighL, "ShinL", [0, -0.25 * sc, 0.02 * sc]);
  rod(shinL, limbCol, [0, 0, 0], [0, -0.23 * sc, -0.02 * sc], legR * 0.82, legR * 0.7, 5);
  rock(shinL, darkBone, [0, -0.24 * sc, 0.04 * sc], [legR * 1.1, 0.04 * sc, legR * 1.6], [0, 0, 0], true);

  const thighR = joint(body, "ThighR", [-0.11 * sc, -0.04 * sc, 0]);
  rod(thighR, limbCol, [0, 0, 0], [0, -0.25 * sc, 0.02 * sc], legR, legR * 0.82, 5);
  const shinR = joint(thighR, "ShinR", [0, -0.25 * sc, 0.02 * sc]);
  rod(shinR, limbCol, [0, 0, 0], [0, -0.23 * sc, -0.02 * sc], legR * 0.82, legR * 0.7, 5);
  rock(shinR, darkBone, [0, -0.24 * sc, 0.04 * sc], [legR * 1.1, 0.04 * sc, legR * 1.6], [0, 0, 0], true);

  let tail: T.Group | undefined;
  if (cfg.hasTail) {
    tail = joint(body, "Tail0", [0, -0.02 * sc, -0.14 * sc]);
    rod(tail, limbCol, [0, 0, 0], [0, -0.1 * sc, -0.42 * sc], 0.065 * sc, 0.022 * sc, 5);
  }

  if (cfg.id === "troglodyte-zombie" && tail) {
    const crest = 0xa9452b, hide = 0x768954, leather = 0x713f30;
    head.scale.setScalar(1.33);
    rock(head, hide, [0,.056,.167],[.099,.062,.117],[.08,0,0],true);
    rock(head, 0x342323,[0,.015,.196],[.089,.028,.095]);
    rock(head, cfg.bodyCol,[0,-.009,.181],[.083,.029,.108]);
    for(let i=0;i<5;i++) {
      rod(head,i%2 ? crest : 0xc67439,[0,.202-i*.019,.069-i*.049],
        [0,.323-i*.026,.015-i*.058],.052,.004,5);
      rod(tail,hide,[0,-.014*i,-.072*i],[0,.073-i*.027,-.074*i-.062],.039,.003,5);
    }
    rod(tail,hide,[0,0,0],[0,-.086,-.384],.117,.055);
    rod(tail,hide,[0,-.086,-.384],[.233,-.111,-.706],.057,.006);
    for(const d of SIDES) {
      rock(head,0x243027,[d*.062,.132,.132],[.043,.032,.039]);
      rock(head,eyeMat,[d*.063,.129,.158],[.028,.02,.023]);
      rod(head,cfg.bodyCol,[d*.019,.136,.146],[d*.132,.176,.066],.021,.042,6);
      rock(head,0x22251c,[d*.043,.077,.255],[.014,.009,.015]);
      for(let i=0;i<3;i++){
        rod(head,bone,[d*(.066-i*.019),.038,.239+i*.015],[d*(.071-i*.019),-.003,.245+i*.015],.011,.001,5);
        rod(head,crest,[d*.082,.124-i*.031,.002],[d*(.203-i*.014),.164-i*.064,-.113],.043,.005,5);
      }
    }
    for(const shin of [shinL,shinR]) {
      rock(shin, hide,[0,-.02,.018],[.085,.088,.073]);
      rod(shin, leather,[0,-.082,0],[0,-.157,-.01],.068,.065);
      for(const i of [-1,0,1]) rod(shin,bone,[i*.042,-.224,.083],[i*.059,-.255,.196],.031,.002,5);
    }
    for(const arm of [armLowR,armLowL]) {
      rod(arm,leather,[0,-.069,.046],[0,-.161,.113],.073,.064);
      rock(arm,hide,[0,-.209,.148],[.073,.076,.084]);
    }
    rod(torso,leather,[0,.028,0],[0,.117,.014],.208,.216);
    rod(torso,leather,[-.192,.416,.209],[.151,.091,.197],.043,.036,6);
    // A battered, iron-bound greatclub on the existing right-hand track.
    rod(armLowR,0x874826,[0,-.038,.393],[0,.187,.677],.066,.107,7);
    for(const f of [.65,.908]) rod(armLowR,0x444050,[0,-.23+.424*f,.114+.576*f],
      [0,-.207+.424*f,.144+.576*f],.094*f+.025,.094*f+.025,8);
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
    const load = attack ? bell(0, 0.25, 0.46) : 0;
    const strike = attack ? bell(0.24, 0.5, 0.84) : 0;
    const flinch = hit ? bell(0, 0.28, 1.0) : 0;
    const fall = death ? smooth((t - 0.1) / 0.78) : 0;

    const shamble = cfg.kind === "zombie" ? 0.1 : 0.04;
    body.position.set(0, bodyY + (idle ? 0.018 * sin(u) * sc : walk ? Math.abs(sin(u)) * 0.04 * sc : 0) - 0.04 * flinch * sc - fall * (bodyY - 0.14 * sc), (0.34 * strike - 0.1 * load - 0.1 * flinch) * sc);
    body.rotation.set((walk ? 0.1 : 0) - 0.14 * load + 0.24 * strike - 0.18 * flinch + 1.48 * fall, walk ? 0.08 * sin(u) : -0.2 * load + 0.26 * strike, (walk ? shamble * sin(u) : 0) + flinch * 0.16 + 0.12 * fall);
    body.scale.set(1 + fall * 0.08, 1, 1 - fall * 0.36);

    torso.rotation.set(-0.12 * load + 0.24 * strike + 0.05 * sin(u) * (1 - fall), -0.16 * load + 0.22 * strike, 0);
    head.rotation.set(-0.08 * load + 0.12 * strike - 0.16 * flinch - 0.28 * fall, 0.12 * sin(u) * (1 - fall), 0);
    if (head2) head2.rotation.set(-0.08 * load + 0.12 * strike - 0.16 * flinch - 0.28 * fall, -0.14 * sin(u) * (1 - fall), 0);

    const legSwing = walk ? 0.48 * sin(u) : 0;
    thighL.rotation.set(legSwing - 0.14 * strike + 0.14 * fall, 0, 0.12 * fall);
    shinL.rotation.set(Math.max(0, -legSwing) * 0.6 + 0.08 * fall, 0, 0);
    thighR.rotation.set(-legSwing + 0.2 * strike - 0.1 * load + 0.12 * fall, 0, -0.12 * fall);
    shinR.rotation.set(Math.max(0, legSwing) * 0.6 + 0.08 * fall, 0, 0);

    const armWalk = walk ? 0.38 * sin(u) : 0;
    armUpR.rotation.set(armWalk - 1.4 * load - 0.9 * strike - 0.25 * flinch - 0.4 * fall, 0, -0.16 - 0.2 * load - 0.45 * fall);
    armLowR.rotation.set(-0.35 - 0.4 * load + 0.35 * strike, 0, 0);
    const leftAtk = cfg.weaponRight === "claw" ? -1.1 * load - 0.95 * strike : 0.15 * load - 0.25 * strike;
    armUpL.rotation.set(-armWalk + leftAtk - 0.25 * flinch - 0.35 * fall, 0, 0.16 + 0.45 * fall);
    armLowL.rotation.set(-0.32, 0, 0);
    if (tail) tail.rotation.set(0.1 * sin(u) * (1 - fall) - 0.2 * fall, 0.2 * sin(u) * (1 - fall), 0);

    root.updateMatrixWorld(true);
    const box = new T.Box3().setFromObject(root, true);
    if (Number.isFinite(box.min.y)) for (const c of root.children) c.position.y -= box.min.y;
  }

  return { root, clips: bakeUndeadClips(root, pose, { Idle: 2.6, Walk: 1.08, Attack: impactCueMs * 0.002, Hit: 0.52, Death: 1.4 }) };
}

export interface SpectralConfig {
  id: string;
  scale: number;
  cloakCol: number;
  wispCol: number;
  eyeCol: number;
  faces?: boolean;
  hooded?: boolean;
}

export function buildSpectralUndead(cfg: SpectralConfig, impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const sc = cfg.scale;
  const eyeMat = lit(cfg.eyeCol);
  const wispMat = lit(cfg.wispCol);

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.56 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);

  // Tapering floating spectral robe / vortex cone
  rod(body, cfg.cloakCol, [0, -0.44 * sc, -0.06 * sc], [0, 0.36 * sc, 0.02 * sc], 0.08 * sc, 0.28 * sc, 7);
  // Swirling wisps at base
  const wisps: T.Group[] = [];
  for (let i = 0; i < 4; i++) {
    const ang = (i / 4) * 2 * PI;
    const w = joint(body, `Wisp${i}`, [Math.cos(ang) * 0.16 * sc, -0.32 * sc, Math.sin(ang) * 0.16 * sc]);
    rod(w, cfg.wispCol, [0, 0, 0], [Math.cos(ang) * 0.1 * sc, -0.22 * sc, Math.sin(ang) * 0.1 * sc - 0.1 * sc], 0.055 * sc, 0.012 * sc, 5);
    wisps.push(w);
  }

  if (cfg.faces) {
    // Caller in Darkness screaming pale faces embedded in swirling black mist!
    for (let i = 0; i < 5; i++) {
      const ang = (i / 5) * 2 * PI - 0.4;
      const fx = Math.sin(ang) * 0.24 * sc;
      const fz = Math.cos(ang) * 0.2 * sc;
      const fy = (-0.06 + (i % 3) * 0.18) * sc;
      rock(body, wispMat, [fx, fy, fz], [0.068 * sc, 0.085 * sc, 0.05 * sc], [0, ang, 0], true);
      rock(body, 0x101018, [fx * 1.15, fy - 0.02 * sc, fz * 1.15], [0.026 * sc, 0.036 * sc, 0.02 * sc], [0, ang, 0], true);
    }
  }

  const head = joint(body, "Head", [0, 0.42 * sc, 0.04 * sc]);
  if (cfg.hooded) {
    rock(head, cfg.cloakCol, [0, 0.1 * sc, -0.02 * sc], [0.16 * sc, 0.18 * sc, 0.18 * sc], [0, 0, 0], true);
    rod(head, cfg.cloakCol, [0, 0.16 * sc, -0.08 * sc], [0, 0.04 * sc, -0.28 * sc], 0.1 * sc, 0.025 * sc, 5);
    rock(head, 0x0a0a0e, [0, 0.09 * sc, 0.08 * sc], [0.11 * sc, 0.12 * sc, 0.08 * sc], [0, 0, 0], true);
  } else {
    rock(head, cfg.wispCol, [0, 0.1 * sc, 0.02 * sc], [0.13 * sc, 0.15 * sc, 0.13 * sc], [0, 0, 0], true);
  }
  for (const s of SIDES) {
    rock(head, eyeMat, [s * 0.052 * sc, 0.11 * sc, 0.145 * sc], [0.028 * sc, 0.022 * sc, 0.018 * sc], [0, 0, 0], true);
  }

  const arms: { side: -1 | 1; upper: T.Group; lower: T.Group }[] = [];
  for (const s of SIDES) {
    const upper = joint(body, `ArmUp${s > 0 ? "L" : "R"}`, [s * 0.25 * sc, 0.28 * sc, 0.04 * sc]);
    rod(upper, cfg.cloakCol, [0, 0, 0], [s * 0.1 * sc, -0.18 * sc, 0.18 * sc], 0.068 * sc, 0.042 * sc, 5);
    const lower = joint(upper, `ArmLow${s > 0 ? "L" : "R"}`, [s * 0.1 * sc, -0.18 * sc, 0.18 * sc]);
    rod(lower, cfg.wispCol, [0, 0, 0], [0, -0.06 * sc, 0.34 * sc], 0.04 * sc, 0.016 * sc, 5);
    for (const dx of [-0.024, 0, 0.024]) {
      rod(lower, eyeMat, [dx * sc, -0.06 * sc, 0.32 * sc], [dx * sc, -0.1 * sc, 0.46 * sc], 0.012 * sc, 0.004 * sc, 4);
    }
    arms.push({ side: s, upper, lower });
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
    const hover = (idle ? 0.06 * sin(u) : walk ? 0.14 + 0.06 * sin(u * 2) : 0) * sc * (1 - fall);

    body.position.set(0, bodyY + hover - 0.05 * flinch * sc - fall * (bodyY - 0.16 * sc), (0.42 * strike - 0.12 * load - 0.12 * flinch) * sc);
    body.rotation.set((walk ? 0.22 : 0.06) - 0.18 * load + 0.28 * strike - 0.18 * flinch + 1.46 * fall, walk ? 0.12 * sin(u) : 0, flinch * 0.18 + 0.14 * fall);
    body.scale.set(1 + fall * 0.2, 1 - fall * 0.45, 1 - fall * 0.35);

    head.rotation.set(-0.1 * load + 0.16 * strike - 0.25 * fall, 0.14 * sin(u) * (1 - fall), 0);
    for (const a of arms) {
      a.upper.rotation.set(-0.6 * load - 0.9 * strike + 0.1 * sin(u) * (1 - fall), a.side * (0.2 * load - 0.22 * strike), a.side * (0.14 + 0.4 * fall));
      a.lower.rotation.set(-0.2 * load + 0.2 * strike, 0, 0);
    }
    for (let i = 0; i < wisps.length; i++) {
      wisps[i].rotation.set(0.2 * sin(u + i) * (1 - fall), 0, 0.2 * Math.cos(u + i) * (1 - fall));
    }

    root.updateMatrixWorld(true);
    const box = new T.Box3().setFromObject(root, true);
    if (Number.isFinite(box.min.y)) for (const c of root.children) c.position.y -= box.min.y;
  }

  return { root, clips: bakeUndeadClips(root, pose, { Idle: 2.6, Walk: 1.48, Attack: impactCueMs * 0.002, Hit: 0.52, Death: 1.4 }) };
}
