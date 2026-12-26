import * as T from "three";
import { joint, sculpt } from "../forja/sculpt";
import { optimizeBipedGeometry } from "../lote11/biped";
import { bakeUndeadClips } from "../lote17/undead";

export const sides = [-1, 1] as const;
export function arthropod(id: string, scale: number) {
  const rank = ["tiny","small","medium","large","huge","gargantuan","colossal"].indexOf(id.split("-").pop()!);
  if (rank < 0) throw Error(id);
  const root = new T.Group();
  root.name = "Root";
  const frame = joint(root, "Carapace");
  frame.scale.setScalar(scale);
  const brush = sculpt();
  function bake(ms: number, pose: (phase: number, step: number, wind: number, strike: number, recoil: number, fall: number) => void) {
    brush.finish();
    optimizeBipedGeometry(root);
    const compact = rank < (id.includes("scorpion") ? 2 : 3);
    const sample = (name: string, t: number) => {
      const pulse = (a:number,b:number,c:number) => T.MathUtils.smoothstep(t,a,b)*(1-T.MathUtils.smoothstep(t,b,c));
      const cycle = name==="Idle" || name==="Walk" ? 2*Math.PI*t : 0;
      const attack = name==="Attack";
      pose(cycle, Number(name==="Walk"), attack ? pulse(0,.24,.48) : 0, attack ? pulse(.25,.5,.84) : 0,
        name==="Hit" ? pulse(0,.26,1) : 0, name==="Death" ? T.MathUtils.smoothstep(t,.08,.88) : 0);
      frame.position.y = 0;
      frame.position.y = -new T.Box3().setFromObject(root,true).min.y;
    };
    const clips = bakeUndeadClips(root,sample,{
      Idle: compact ? 2 : 2.6, Walk: compact ? .9 : id.includes("scorpion") ? 1.06 : 1.12,
      Attack: ms*.002, Hit: compact ? .54 : .52, Death: compact ? 1.02 : 1.4,
    },true);
    return {root,clips};
  }
  return {frame,rank,bake,...brush};
}
