import * as T from "three";
import { sculpt, joint } from "../forja/sculpt";
import { optimizeBipedGeometry } from "../lote11/biped";
import { bakeUndeadClips } from "../lote17/undead";

const SIDES = [-1, 1] as const;
const { sin, cos, PI } = Math;
const smooth = (v: number) => T.MathUtils.smoothstep(v, 0, 1);
const bell = (t: number, a: number, b: number, c: number) =>
  smooth((t - a) / (b - a)) * smooth((c - t) / (c - b));

function groundRoot(root: T.Group) {
  root.updateMatrixWorld(true);
  const box = new T.Box3().setFromObject(root, true);
  if (Number.isFinite(box.min.y)) for (const c of root.children) c.position.y -= box.min.y;
}

export interface MephitPalette {
  element: "air" | "dust" | "earth" | "fire" | "ice" | "magma" | "ooze" | "salt" | "steam" | "water";
  skin: number;
  skinDark: number;
  wing: number;
  wingEdge: number;
  accent: number;
  eye: number;
  hornStyle: "swept" | "flame" | "crystal" | "rock" | "drip";
  bulky?: boolean;
  roughness?: number;
  metalness?: number;
  opacity?: number;
}

export function buildMephit(impactCueMs: number, pal: MephitPalette) {
  const { rock, rod, lit, plate, loop, finish } = sculpt();
  const e = pal.element;
  const sc = pal.bulky ? 0.88 : 0.84;
  const wMul = pal.bulky ? 1.24 : 1.0;
  const eyeMat = lit(pal.eye);
  const accentMat = pal.hornStyle === "flame" || pal.hornStyle === "crystal" ? lit(pal.accent) : pal.accent;

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.34 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);

  // Wiry impish torso + hunch shoulders
  const torso = joint(body, "Torso", [0, 0, 0]);
  rod(torso, pal.skin, [0, 0, 0], [0, 0.3 * sc, 0.03 * sc], 0.11 * sc * wMul, 0.14 * sc * wMul, 7);
  rock(torso, pal.skinDark, [0, 0.25 * sc, 0.01 * sc], [0.16 * sc * wMul, 0.1 * sc, 0.12 * sc * wMul], [0, 0, 0], true);
  if (pal.hornStyle === "rock") {
    for (const s of SIDES) {
      rock(torso, pal.accent, [s * 0.17 * sc, 0.3 * sc, 0], [0.09 * sc, 0.08 * sc, 0.09 * sc], [0.2, 0.4 * s, 0.2], true);
    }
  } else if (pal.hornStyle === "flame" || pal.hornStyle === "drip") {
    rock(torso, accentMat, [0, 0.18 * sc, 0.11 * sc], [0.075 * sc, 0.09 * sc, 0.045 * sc], [0, 0, 0], true);
  }

  // Impish pointed-ear head + elemental horns/crest + sharp fangs
  const head = joint(torso, "Head", [0, 0.34 * sc, 0.05 * sc]);
  rock(head, pal.skin, [0, 0.09 * sc, 0.02 * sc], [0.105 * sc * wMul, 0.11 * sc, 0.115 * sc], [0, 0, 0], true);
  rock(head, pal.skinDark, [0, 0.06 * sc, 0.12 * sc], [0.05 * sc, 0.038 * sc, 0.055 * sc], [0, 0, 0], true);
  for (const s of SIDES) {
    // Pointed goblin/imp ears
    rod(head, pal.skin, [s * 0.09 * sc, 0.1 * sc, 0], [s * 0.21 * sc, 0.15 * sc, -0.05 * sc], 0.03 * sc, 0.008 * sc, 4);
    // Glowing elemental eyes
    rock(head, eyeMat, [s * 0.045 * sc, 0.11 * sc, 0.115 * sc], [0.024 * sc, 0.018 * sc, 0.014 * sc], [0, 0, 0], true);
    // Elemental horns/crest
    if (pal.hornStyle === "flame") {
      rod(head, accentMat, [s * 0.055 * sc, 0.18 * sc, 0.01 * sc], [s * 0.09 * sc, 0.34 * sc, -0.05 * sc], 0.032 * sc, 0.006 * sc, 5);
    } else if (pal.hornStyle === "crystal") {
      rod(head, accentMat, [s * 0.06 * sc, 0.18 * sc, 0], [s * 0.13 * sc, 0.33 * sc, -0.04 * sc], 0.028 * sc, 0.005 * sc, 4);
    } else if (pal.hornStyle === "rock") {
      rock(head, pal.accent, [s * 0.07 * sc, 0.2 * sc, -0.01 * sc], [0.055 * sc, 0.06 * sc, 0.055 * sc], [0.3, s * 0.5, 0], true);
    } else {
      rod(head, pal.accent, [s * 0.055 * sc, 0.17 * sc, 0.01 * sc], [s * 0.14 * sc, 0.28 * sc, -0.09 * sc], 0.026 * sc, 0.007 * sc, 5);
    }
  }
  if (pal.hornStyle === "flame" || pal.hornStyle === "crystal") {
    rod(head, accentMat, [0, 0.19 * sc, 0], [0, 0.36 * sc, -0.06 * sc], 0.032 * sc, 0.005 * sc, 5);
  }

  head.scale.setScalar(pal.bulky ? 1.26 : 1.39);
  rock(head,0x271927,[0,.028,.119],[.051,.019,.028]);
  for(const s of SIDES){
    rod(head,0xffecc7,[s*.03,.036,.135],[s*.032,.007,.147],.011,.001,5);
    rock(head,0x241731,[s*.041,.096,.093],[.037,.025,.021],[0,0,s*.24]);
    rock(head,eyeMat,[s*.04,.094,.111],[.024,.013,.009],[0,0,s*.24]);
    rod(head,pal.skinDark,[s*.008,.106,.111],[s*.083,.135,.073],.012,.021,5);
    plate(head,pal.skinDark,[0,0,0],[[s*.06,.114],[s*.203,.153],[s*.077,.042]],.014);
    rod(torso,pal.wingEdge,[s*.119,.205,.058],[0,.119,.103],.028,.011,6);
    for(let j=0;j<3;j++){
      const x=s*(.05+j*.032);
      if(e==="fire" || e==="magma"){
        rod(head,e==="fire"?accentMat:pal.skinDark,[x,.135,-.025],[x*1.53,.325-j*.052,-.107],.039,.002,5);
        rod(torso,accentMat,[s*.027,.138+j*.037,.091],[s*.095,.18+j*.032,.056],.009,.004,5);
      }else if(e==="earth" || e==="salt"){
        rock(torso,j===1?pal.skin:pal.accent,[s*(.142+j*.02),.245-j*.028,.034],[.075,.063,.074],[0,.3,s*.44]);
        rod(head,pal.wingEdge,[x,.139,0],[x*1.15,.224-j*.018,-.026],.037,.024,4);
      }else if(e==="ice" || e==="water"){
        rod(head,pal.wingEdge,[s*.068,.111-j*.021,0],[s*(.175-j*.019),.145-j*.067,-.086],.029,.002,4);
      }else if(e==="steam" || e==="ooze"){
        rock(head,pal.wing,[x,.177-j*.023,-.018],[.057,.068,.066],[0,0,0],true);
      }else {
        rod(head,pal.wingEdge,[x,.143,-.02],[x*1.65,.248-j*.023,-.164],.038,.001,6);
      }
    }
  }
  // Wide flapping elemental bat/membrane wings
  const wings = SIDES.map((s) => {
    const w = joint(torso, s < 0 ? "WingR" : "WingL", [s * 0.11 * sc, 0.24 * sc, -0.08 * sc]);
    rod(w, pal.wingEdge, [0, 0, 0], [s * 0.34 * sc, 0.22 * sc, -0.06 * sc], 0.024 * sc, 0.016 * sc, 5);
    rod(w, pal.wingEdge, [s * 0.34 * sc, 0.22 * sc, -0.06 * sc], [s * 0.58 * sc, 0.06 * sc, -0.04 * sc], 0.016 * sc, 0.008 * sc, 5);
    const fan=joint(w,s>0?"FanL":"FanR",[s*.284,.184,-.054]);
    const scallop = e==="dust" ? .156 : e==="earth" ? .018 : .072;
    for(let i=0;i<5;i++){
      const x=.284-i*.113;
      const y=-.162-.168*Math.sin(i*.75);
      const end: [number,number,number]=[s*x,y,0];
      if(e==="steam"){
        rock(fan,pal.wing,[s*x*.71,y*.58,0],[.098,.103,.052],[0,0,0],true);
      }else if(e==="air" || e==="ice" || e==="fire"){
        const bend=e==="fire" ? .102 : e==="air" ? .16 : 0;
        plate(fan,i%2?pal.wing:pal.skin,[0,0,-i*.009],
          [[0,.036],[s*(x*.68+.079),y*.63],[s*(x+bend),y-.061],[s*(x*.68-.064),y*.64]],.013);
      }else{
        plate(fan,i%2?pal.wing:pal.skin,[0,0,-i*.006],
          [[0,.021],[s*x,y],[s*(x-.051),y+scallop],[s*(x-.111),y+.026]],.014);
      }
      rod(fan,pal.wingEdge,[0,0,.021],end,.014,.003,5);
      if(e==="ooze")rock(fan,pal.accent,end,[.025,.058,.022]);
      if(e==="salt")rock(fan,pal.accent,end,[.043,.049,.025],[0,0,.7]);
      if(e==="magma")rod(fan,accentMat,[0,0,.026],[s*x*.77,y*.77,.02],.009,.002,5);
    }
    return {s,w,fan};
  });

  // Curled elemental imp tail
  const tail = joint(body, "Tail", [0, 0.04 * sc, -0.1 * sc]);
  rod(tail, pal.skinDark, [0, 0, 0], [0, -0.04 * sc, -0.24 * sc], 0.032 * sc, 0.018 * sc, 5);
  rod(tail, pal.accent, [0, -0.04 * sc, -0.24 * sc], [0, 0.08 * sc, -0.36 * sc], 0.018 * sc, 0.008 * sc, 5);

  // Digitigrade perched imp legs
  const legs = SIDES.map((s) => {
    const leg = joint(body, s < 0 ? "LegR" : "LegL", [s * 0.09 * sc, 0, 0]);
    rod(leg, pal.skinDark, [0, 0, 0], [s * 0.02 * sc, -0.18 * sc, 0.06 * sc], 0.048 * sc * wMul, 0.036 * sc, 5);
    rod(leg, pal.skin, [s * 0.02 * sc, -0.18 * sc, 0.06 * sc], [s * 0.02 * sc, -0.34 * sc, 0.02 * sc], 0.035 * sc, 0.028 * sc, 5);
    rock(leg, pal.wingEdge, [s * 0.02 * sc, -0.34 * sc, 0.08 * sc], [0.045 * sc, 0.025 * sc, 0.075 * sc], [0, 0, 0], true);
    return { s, leg };
  });

  // Clawed arms ready to slash!
  const arms = SIDES.map((s) => {
    const arm = joint(torso, s < 0 ? "ArmR" : "ArmL", [s * 0.16 * sc * wMul, 0.25 * sc, 0.02 * sc]);
    rod(arm, pal.skin, [0, 0, 0], [s * 0.06 * sc, -0.16 * sc, 0.08 * sc], 0.042 * sc * wMul, 0.032 * sc, 5);
    const fore = joint(arm, s < 0 ? "ForeR" : "ForeL", [s * 0.06 * sc, -0.16 * sc, 0.08 * sc]);
    rod(fore, pal.skinDark, [0, 0, 0], [0, -0.04 * sc, 0.16 * sc], 0.034 * sc * wMul, 0.028 * sc, 5);
    // 3 sharp elemental claws
    for (const ci of [-1, 0, 1]) {
      rod(fore, accentMat, [ci * 0.018 * sc, -0.04 * sc, 0.16 * sc], [ci * 0.022 * sc, -0.05 * sc, 0.25 * sc], 0.011 * sc, 0.003 * sc, 4);
    }
    return { s, arm, fore };
  });

  if(e==="air" || e==="steam"){
    for(let i=0;i<3;i++)loop(tail,pal.wingEdge,[0,.052+i*.034,-.29],.078-i*.019,.009,[Math.PI/2,0,.32],9);
  }else if(e==="water"){
    for(const s of SIDES)rock(tail,pal.wing,[s*.048,.064,-.319],[.044,.08,.029],[0,0,-s*.74]);
  }else rock(tail,accentMat,[0,.071,-.295],[.051,.083,.049],[0,0,.23]);
  for(const {arm,fore,s} of arms){
    rock(arm,pal.skin,[s*.01,0,0],[.061,.068,.069]);
    rock(fore,pal.skin,[0,-.031,.128],[.049,.038,.061]);
    for(const k of [-1,0,1])rod(fore,pal.wingEdge,[k*.024,-.024,.143],[k*.039,-.069,.222],.017,.002,5);
  }
  for(const {leg,s} of legs){
    rock(leg,pal.skin,[s*.014,-.093,0],[.054,.09,.057]);
    for(const i of [-1,1])rod(leg,pal.accent,[s*.015,-.276,.064],[s*.015+i*.033,-.293,.123],.019,.002,5);
  }
  finish();
  optimizeBipedGeometry(root);
  if (pal.roughness !== undefined || pal.metalness !== undefined || pal.opacity !== undefined) {
    root.traverse((obj) => {
      if (obj instanceof T.Mesh && obj.material instanceof T.MeshStandardMaterial) {
        if (pal.roughness !== undefined) obj.material.roughness = pal.roughness;
        if (pal.metalness !== undefined) obj.material.metalness = pal.metalness;
        if (pal.opacity !== undefined) {
          obj.material.transparent = true;
          obj.material.opacity = pal.opacity;
        }
      }
    });
  }

  function pose(name: string, t: number) {
    const idle = name === "Idle";
    const walk = name === "Walk";
    const attack = name === "Attack";
    const hit = name === "Hit";
    const death = name === "Death";
    const u = idle || walk ? t * 2 * PI : 0;
    const load = attack ? bell(t, 0, 0.24, 0.45) : 0;
    const strike = attack ? bell(t, 0.24, 0.5, 0.85) : 0;
    const flinch = hit ? bell(t, 0, 0.3, 1) : 0;
    const fall = death ? smooth(t / 0.86) : 0;

    const hover = idle ? sin(u) * 0.03 * sc : walk ? sin(u * 2) * 0.04 * sc : 0;
    body.position.set(0, bodyY * (1 - 0.66 * fall) + hover, strike * 0.24 * sc - load * 0.08 * sc - flinch * 0.08 * sc);
    body.rotation.set(0.08 + (walk ? 0.22 : 0) + strike * 0.34 - load * 0.2 - flinch * 0.28 + fall * 1.34, 0, fall * 0.14);
    body.scale.set(1, 1 - 0.42 * fall, 1);

    torso.rotation.set(strike * 0.22 - load * 0.16, idle ? sin(u) * 0.08 : 0, 0);
    head.rotation.set(idle ? sin(u) * 0.08 : strike * 0.15, idle ? cos(u) * 0.1 : 0, 0);
    tail.rotation.set((idle ? sin(u) * 0.2 : 0) - strike * 0.25 + fall * 0.4, idle ? cos(u) * 0.22 : 0, 0);

    const flap = idle ? sin(u * 2) * 0.42 : walk ? sin(u * 2) * 0.58 : load*.55 - strike*.45;
    for (const wg of wings) {
      wg.fan.rotation.y=wg.s*(flap*.42+fall*1.28);
      wg.w.rotation.set(fall * 0.55, wg.s * (-0.28 + flap - fall * 0.45), wg.s * (0.1 + flap * 0.28 - fall * 0.65));
    }
    for (const l of legs) {
      l.leg.rotation.set((walk ? 0.25 + sin(u + (l.s < 0 ? 0 : PI)) * 0.24 : 0.12) - strike * 0.2, 0, 0);
    }
    for (const a of arms) {
      const asym = a.s < 0 ? 1 : 0.82;
      a.arm.rotation.set(
        load * 0.65 * asym - strike * 1.05 * asym + (idle ? sin(u + a.s) * 0.12 : 0) + fall * 0.4,
        a.s * (0.16 - strike * 0.32),
        a.s * (0.12 + fall * 0.5),
      );
      a.fore.rotation.set(-0.2 + load * 0.25 - strike * 0.22, 0, 0);
    }
    groundRoot(root);
    // The vertical motion is local to the flying rig. Keep the landing grounded.
    body.position.y += (1-fall)*(.022 + hover*.6);
  }

  const clips = bakeUndeadClips(root, pose, {
    Idle: 2.0,
    Walk: 0.95,
    Attack: Number(Math.max(0.8, (impactCueMs / 1000) * 2).toFixed(3)),
    Hit: 0.54,
    Death: 1.05,
  }, true);
  return { root, clips };
}
