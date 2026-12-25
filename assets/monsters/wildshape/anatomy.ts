import * as T from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { sculpt, vec, type Point } from "../forja/sculpt";

// The original species-specific joint hierarchy supplies all measurements.
// Work in each joint's local coordinates so the exported clips keep their pivots.
export function anatomy(id: string): ReturnType<typeof sculpt> {
  const base = sculpt();
  const luminous = new Set<number>();
  const pieces = new Map<T.Group,T.BufferGeometry[]>();
  const marine = /shark|porpoise|orca|manta|elasmosaurus/.test(id);
  const reptile = /snake|constrictor|viper|crocodile|lizard|raptor|nychus|saurus|triceratops/.test(id);
  const cephalopod = /squid|octopus/.test(id);
  const bird = /hawk|owl|raven/.test(id);
  const equine = /horse|mule|pony|donkey/.test(id);
  const fur = !marine && !reptile && !bird && !cephalopod;
  const lit = (c:number) => { luminous.add(c); return base.lit(c); };
  function paint(n:T.Group, g:T.BufferGeometry, color:number, detailed:boolean) {
    g.deleteAttribute("uv");
    const p=g.getAttribute("position");
    const rgb=new Float32Array(p.count*3);
    const tint=new T.Color(color);
    const light=new T.Color();
    for(let j=0;j<p.count;j++) {
      const x=p.getX(j), y=p.getY(j), z=p.getZ(j);
      const noise=Math.sin(68*x+19*y+72*z)*Math.cos(93*y-37*z);
      const stripes=Math.cos(37*z+6*Math.sin(8*y)+3*x);
      let value=.91+.09*y;
      light.copy(tint);
      if(detailed) {
        if(marine) {
          light.lerp(new T.Color(0xbdd0cd),.45*T.MathUtils.smoothstep(-y,.2,.85));
          value+=.07*Math.cos(10*y+4*z);
        } else if(cephalopod) {
          value+=.22*noise+.08*stripes;
          if(noise>.65) light.lerp(new T.Color(0xe5ad79),.24);
        } else if(reptile) {
          const bands=id==="megaraptor"? .44 : id==="deinonychus"? .28 : .19;
          value-=bands*T.MathUtils.smoothstep(stripes,.1,.85);
          value+=.16*noise;
        } else if(bird) {
          value+=.18*Math.sin(24*z+2*Math.cos(16*x))+.08*noise;
        } else {
          value+=.11*noise+.11*y;
          if(id==="hyena"||id==="cat") value-=.43*Math.max(0,stripes)*Math.max(0,Math.sin(34*y-5*z));
          if(id==="bison"||id==="boar"||id==="dire-boar") value-=.26*Math.max(0,z);
          if(equine) value+=.09*Math.sin(9*x+4*y);
        }
      }
      rgb.set(light.multiplyScalar(value).toArray().map(v => T.MathUtils.clamp(v,0,1)),3*j);
    }
    g.setAttribute("color",new T.BufferAttribute(rgb,3));
    if(!pieces.has(n)) pieces.set(n,[]);
    pieces.get(n)!.push(g);
  }
  const rock:ReturnType<typeof sculpt>["rock"]=(n,c,p,r,rot=[0,0,0],smooth=false)=>{
    if(luminous.has(c)) return base.rock(n,c,p,r,rot,smooth);
    const radius=Math.max(...r);
    const major=radius>.105 && smooth && !/Foot|Paw|Hoof|Eye/.test(n.name);
    const trunk=major && /Body|Chest|Pelvis|Torso|Mantle/.test(n.name);
    const fine=radius<.04;
    const g=new T.SphereGeometry(1,trunk?24:major?14:fine?6:9,trunk?14:major?9:fine?4:6);
    const pos=g.getAttribute("position");
    for(let j=0;j<pos.count;j++){
      let x=pos.getX(j),y=pos.getY(j),z=pos.getZ(j);
      if(trunk){
        const shoulders=Math.exp(-14*(z-.45)**2);
        const haunch=Math.exp(-20*(z+.58)**2);
        const width=marine ? 1+.13*z : cephalopod?1-.09*z :
          equine? .98+.13*haunch+.09*shoulders : .97+.14*shoulders+.08*haunch;
        x*=width;
        if(fur) y+=.07*shoulders-.05*Math.cos(z*5)*(1-y*y);
        if(reptile) y+=.05*Math.sin(z*4);
        if(bird) y+=.11*z;
      }
      if(major && /Head|Skull/.test(n.name)){
        x*=1-(reptile?.21:.13)*Math.max(0,z);
        y+=.055*(1-y*y)*(1-z*z);
      }
      if(fur && major) {
        const edge=.014*Math.sin(31*x+18*z)*Math.sin(21*y-11*z);
        x*=1+edge;y*=1+edge;
      }
      pos.setXYZ(j,x,y,z);
    }
    paint(n,g,c,major);
    g.scale(...r).applyQuaternion(new T.Quaternion().setFromEuler(new T.Euler(...rot))).translate(...p);
    g.computeVertexNormals();
  };
  const rod:ReturnType<typeof sculpt>["rod"]=(n,c,a,b,r,t=r,count=8)=>{
    const d=vec(b).sub(vec(a)), len=d.length();
    if(luminous.has(c)||len<.0001) return base.rod(n,c,a,b,r,t,count);
    const limb=/Upper|Lower|Leg|Arm|Shin|Thigh|Calf|Forearm/.test(n.name);
    const feather=bird && /Wing|Tail/.test(n.name);
    const neck=/Neck|Tail|Spine|Tentacle|Trunk/.test(n.name);
    const taper=t<r*.38;
    const thick=Math.max(r,t)>.041;
    const rings=thick?6:3;
    const g=new T.CylinderGeometry(t,r,len,thick?12:Math.max(5,count),rings);
    const pos=g.getAttribute("position");
    for(let j=0;j<pos.count;j++){
      let x=pos.getX(j),y=pos.getY(j),z=pos.getZ(j);
      const u=y/len+.5, arc=Math.sin(Math.PI*u);
      const muscle=limb&&!taper;
      const profile=muscle? .85+.31*arc+.13*Math.sin(2*Math.PI*u) :
        neck?1+.09*arc:feather?.7+.52*arc:.87+.16*arc;
      x*=profile;z*=profile;
      if(muscle) {
        y+=Math.min(.09*len,.38*r)*(u*2-1);
        z*=1.12;
      }
      if(feather){x*=1.5;z*=.53;}
      if(taper) z+=arc*Math.min(len*.075,r*.38);
      if(thick && !taper && /Head|Jaw/.test(n.name)) x*=1.12;
      pos.setXYZ(j,x,y,z);
    }
    paint(n,g,c,thick);
    g.computeVertexNormals();
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),d.normalize()))
      .translate(...vec(a).lerp(vec(b),.5).toArray());
  };
  function finish(){
    base.finish();
    const material=new T.MeshStandardMaterial({vertexColors:true,roughness:fur?.88:marine?.43:.68,side:T.DoubleSide});
    for(const [n,parts] of pieces){
      const g=mergeGeometries(parts);
      if(!g) throw Error("Falha ao unir malhas de "+id);
      n.add(new T.Mesh(g,material));
    }
  }
  return {...base,rock,rod,lit,finish};
}
